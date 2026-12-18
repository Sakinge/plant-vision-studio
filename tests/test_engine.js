// Unit tests for frontend recognition logic (no browser or external dependencies required)
//
// Usage:
//   node tests/test_engine.js
//
// How it works: loads the real web/js/app.js via Node's vm module with minimal stubs
// for document / localStorage / fetch, then directly tests resolveEngine() and recognizeLocal().
// This tests the actual production code rather than a duplicated copy.

const fs = require('fs');
const vm = require('vm');
const path = require('path');

const APP_JS = process.argv[2] || path.join(__dirname, '..', 'web', 'js', 'app.js');
const code = fs.readFileSync(APP_JS, 'utf8');

const mockDetect = {
    success: true,
    detections: [
        { class: 'potted plant', confidence: 0.87, bbox: [120, 88, 402, 366] },
        { class: 'person', confidence: 0.31, bbox: [10, 10, 60, 120] },
    ],
    image_base64: 'data:image/jpeg;base64,AAAA',
    count: 2,
    inference_time: 0.42,
};

const calls = [];

const sandbox = {
    console,
    window: { location: { protocol: 'http:', hash: '', href: 'http://127.0.0.1:5000/' } },
    document: {
        addEventListener() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
        getElementById() { return null; },
        createElement() { return { style: {}, classList: { add() {}, toggle() {} }, appendChild() {} }; },
        body: { appendChild() {}, style: {} },
    },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    Chart: function () { return { destroy() {} }; },
    FormData: class { constructor() { this.data = {}; } append(k, v) { this.data[k] = v; } },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    navigator: { userAgent: 'node' },
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: (f) => f(),
    fetch: async (url) => {
        if (typeof url === 'string' && url.startsWith('data:')) {
            return { blob: async () => ({ size: 8, type: 'image/jpeg' }) };
        }
        calls.push({ url });
        return { ok: true, status: 200, json: async () => mockDetect };
    },
};
sandbox.globalThis = sandbox;

vm.createContext(sandbox);
// Append export in the same lexical scope to access const-declared state and functions
vm.runInContext(
    code + '\n;globalThis.__api = { state, resolveEngine, recognizeLocal, ENGINES };',
    sandbox,
    { filename: 'app.js' }
);
const api = sandbox.__api;

(async () => {
    let pass = 0, fail = 0;
    const check = (name, cond, extra = '') => {
        if (cond) { console.log(`  [PASS] ${name}`); pass++; }
        else { console.log(`  [FAIL] ${name} ${extra}`); fail++; }
    };

    console.log('\n=== 1. resolveEngine (Engine Selection) ===');
    api.state.localAvailable = true;
    api.state.settings.engine = 'auto';
    api.state.settings.apiKey = '';
    check('auto + no Key + local available -> local', api.resolveEngine() === 'local', `got ${api.resolveEngine()}`);

    api.state.settings.apiKey = 'abc123';
    check('auto + with Key -> cloud', api.resolveEngine() === 'cloud', `got ${api.resolveEngine()}`);

    api.state.settings.apiKey = '';
    api.state.localAvailable = false;
    check('auto + no Key + local unavailable -> cloud', api.resolveEngine() === 'cloud', `got ${api.resolveEngine()}`);
    api.state.localAvailable = true;

    api.state.settings.engine = 'local';
    check('force local -> local', api.resolveEngine() === 'local');
    api.state.settings.engine = 'cloud';
    check('force cloud -> cloud', api.resolveEngine() === 'cloud');

    console.log('=== 2. recognizeLocal (Local Result Adapter) ===');
    api.state.settings.engine = 'local';
    const res = await api.recognizeLocal('data:image/jpeg;base64,AAAA');
    check('engine = local', res.engine === 'local');
    check('engineLabel = Local YOLOv8', res.engineLabel === 'Local YOLOv8');
    check('preserves annotatedImage', res.annotatedImage.startsWith('data:image/jpeg'));
    check('passes through inferenceTime', res.inferenceTime === 0.42);
    check('results.length = 2', res.results.length === 2, `got ${res.results.length}`);
    check('maps class name', res.results[0].name === 'potted plant');
    check('maps confidence score', Math.abs(res.results[0].score - 0.87) < 1e-9);
    check('all required render fields present', ['name', 'commonNames', 'scientificName', 'score', 'family', 'genus'].every(k => k in res.results[0]));
    check('calls /api/detect', calls.some(c => c.url === '/api/detect'), JSON.stringify(calls.map(c => c.url)));

    console.log('=== 3. Empty Detection Results ===');
    mockDetect.detections = [];
    const empty = await api.recognizeLocal('data:image/jpeg;base64,AAAA');
    check('returns "Unrecognized" when no objects detected', empty.results[0].name === 'Unrecognized');

    console.log(`\nResult: ${pass} passed / ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
