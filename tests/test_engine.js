// 前端识别逻辑的单元测试（不需要浏览器 / 不需要装依赖）
//
// 用法：
//   node tests/test_engine.js
//
// 原理：用 Node 的 vm 加载真实的 web/js/app.js，给 document / localStorage / fetch
// 打最小桩，然后直接调用 resolveEngine() 与 recognizeLocal() 验证行为。
// 这样测的是真正会跑的那份代码，而不是复制一份逻辑。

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
// 在同一个词法作用域里追加导出，才能访问 const 声明的 state / 函数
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

    console.log('\n=== 1. resolveEngine（引擎选择）===');
    api.state.localAvailable = true;
    api.state.settings.engine = 'auto';
    api.state.settings.apiKey = '';
    check('auto + 无 Key + 本地可用 → local', api.resolveEngine() === 'local', `得到 ${api.resolveEngine()}`);

    api.state.settings.apiKey = 'abc123';
    check('auto + 有 Key → cloud', api.resolveEngine() === 'cloud', `得到 ${api.resolveEngine()}`);

    api.state.settings.apiKey = '';
    api.state.localAvailable = false;
    check('auto + 无 Key + 本地不可用 → cloud', api.resolveEngine() === 'cloud', `得到 ${api.resolveEngine()}`);
    api.state.localAvailable = true;

    api.state.settings.engine = 'local';
    check('强制 local → local', api.resolveEngine() === 'local');
    api.state.settings.engine = 'cloud';
    check('强制 cloud → cloud', api.resolveEngine() === 'cloud');

    console.log('=== 2. recognizeLocal（本地结果适配）===');
    api.state.settings.engine = 'local';
    const res = await api.recognizeLocal('data:image/jpeg;base64,AAAA');
    check('engine = local', res.engine === 'local');
    check('engineLabel = 本地 YOLOv8', res.engineLabel === '本地 YOLOv8');
    check('保留标注图', res.annotatedImage.startsWith('data:image/jpeg'));
    check('推理耗时透传', res.inferenceTime === 0.42);
    check('结果条数 = 2', res.results.length === 2, `得到 ${res.results.length}`);
    check('类别名映射', res.results[0].name === 'potted plant');
    check('置信度映射', Math.abs(res.results[0].score - 0.87) < 1e-9);
    check('渲染所需字段齐全', ['name', 'commonNames', 'scientificName', 'score', 'family', 'genus'].every(k => k in res.results[0]));
    check('请求打到 /api/detect', calls.some(c => c.url === '/api/detect'), JSON.stringify(calls.map(c => c.url)));

    console.log('=== 3. 空检测结果 ===');
    mockDetect.detections = [];
    const empty = await api.recognizeLocal('data:image/jpeg;base64,AAAA');
    check('无目标时返回「无法识别」', empty.results[0].name === '无法识别');

    console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
    process.exit(fail ? 1 : 0);
})();
