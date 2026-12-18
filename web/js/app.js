/* ============================================================
   PlantVision Pro - Main Application
   Powered by Pl@ntNet API (Free)
   ============================================================ */

// ─── Constants ───────────────────────────────────────────
const STORAGE_KEYS = {
    HISTORY: 'plantvision_history',
    ENCYCLOPEDIA: 'plantvision_encyclopedia',
    SETTINGS: 'plantvision_settings',
};

// PlantNet API via local proxy (server.py forwards to my-api.plantnet.org)
const PLANTNET = {
    PROXY: '/api/plantnet',
    PROJECT: 'all',
};

// Detect if running from file:// (API calls will be blocked by browser)
const IS_FILE_PROTOCOL = window.location.protocol === 'file:';

const CHART_COLORS = [
    '#0B6E4F', '#3DA87A', '#F7B32B', '#4299E1', '#E53E3E',
    '#805AD5', '#38B2AC', '#ED8936', '#48BB78', '#667EEA',
];

// ─── State ───────────────────────────────────────────────
const state = {
    currentSection: 'dashboard',
    currentImageBase64: null,   // base64 for preview & history thumbnail
    currentImageFile: null,     // File object for API upload
    currentResults: null,       // last API result
    isRecognizing: false,
    localAvailable: null,       // Whether ultralytics is installed on backend (from /api/health)
    settings: {
        apiKey: '',
        engine: 'auto',      // auto | cloud | local
    },
};

// ─── DOM Refs Cache ──────────────────────────────────────
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

// ─── Initialize ──────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
    initNavigation();
    initUpload();
    initRecognize();
    initHistory();
    initAnalytics();
    initEncyclopedia();
    initSettings();
    initModals();
    initSearch();
    initSidebarToggle();
    updateDashboard();
    updateApiStatusUI();
    checkServiceHealth();
});

// ═══════════════════════════════════════════════════════════
//  NAVIGATION
// ═══════════════════════════════════════════════════════════
function initNavigation() {
    $$('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            if (!item.dataset.section) return;   // External links (e.g. Local Detection) are handled by browser navigation
            e.preventDefault();
            navigateTo(item.dataset.section);
        });
    });

    window.addEventListener('hashchange', () => {
        const hash = window.location.hash.slice(1) || 'dashboard';
        navigateTo(hash, true);
    });

    if (window.location.hash) {
        const initial = window.location.hash.slice(1);
        if (['dashboard','recognize','history','analytics','encyclopedia','settings'].includes(initial)) {
            navigateTo(initial, true);
        }
    }
}

function navigateTo(section, fromHash = false) {
    if (state.currentSection === section && !fromHash) return;
    state.currentSection = section;

    $$('.nav-item').forEach(item => {
        item.classList.toggle('active', item.dataset.section === section);
    });

    $$('.section').forEach(sec => sec.classList.remove('active'));
    const target = document.getElementById(`section-${section}`);
    if (target) target.classList.add('active');

    const titles = {
        dashboard: 'Dashboard',
        recognize: 'Recognition',
        history: 'History',
        analytics: 'Analytics',
        encyclopedia: 'Encyclopedia',
        settings: 'Settings',
    };
    const titleEl = document.getElementById('pageTitle');
    if (titleEl) titleEl.textContent = titles[section] || section;

    if (!fromHash) window.location.hash = section;

    if (section === 'dashboard') updateDashboard();
    if (section === 'history') renderHistory();
    if (section === 'analytics') renderAllAnalytics();
    if (section === 'encyclopedia') renderEncyclopedia();
    if (section === 'settings') updateSettingsInfo();

    document.getElementById('sidebar')?.classList.remove('mobile-open');
}

// ═══════════════════════════════════════════════════════════
//  UPLOAD HANDLING
// ═══════════════════════════════════════════════════════════
function initUpload() {
    document.getElementById('btnHeroUpload')?.addEventListener('click', () => {
        document.getElementById('heroFileInput')?.click();
    });

    document.getElementById('btnHeroCamera')?.addEventListener('click', () => {
        document.getElementById('cameraInput')?.click();
    });

    document.getElementById('heroFileInput')?.addEventListener('change', (e) => {
        if (e.target.files[0]) {
            handleFileSelect(e.target.files[0]);
            navigateTo('recognize');
        }
    });

    document.getElementById('cameraInput')?.addEventListener('change', (e) => {
        if (e.target.files[0]) {
            handleFileSelect(e.target.files[0]);
            navigateTo('recognize');
        }
    });

    document.getElementById('btnUploadSelect')?.addEventListener('click', () => {
        document.getElementById('recognizeFileInput')?.click();
    });

    document.getElementById('recognizeFileInput')?.addEventListener('change', (e) => {
        if (e.target.files[0]) handleFileSelect(e.target.files[0]);
    });

    // Drag & Drop on upload zone
    const uploadZone = document.getElementById('uploadZone');
    if (uploadZone) {
        uploadZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadZone.classList.add('drag-over');
        });
        uploadZone.addEventListener('dragleave', () => {
            uploadZone.classList.remove('drag-over');
        });
        uploadZone.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadZone.classList.remove('drag-over');
            const file = e.dataTransfer.files[0];
            if (file && file.type.startsWith('image/')) handleFileSelect(file);
        });
    }

    // Drag & Drop on hero area
    const heroUpload = document.getElementById('heroUpload');
    if (heroUpload) {
        heroUpload.addEventListener('dragover', (e) => {
            e.preventDefault();
            heroUpload.style.borderColor = 'var(--primary-light)';
            heroUpload.style.background = 'var(--primary-paler)';
        });
        heroUpload.addEventListener('dragleave', () => {
            heroUpload.style.borderColor = '';
            heroUpload.style.background = '';
        });
        heroUpload.addEventListener('drop', (e) => {
            e.preventDefault();
            heroUpload.style.borderColor = '';
            heroUpload.style.background = '';
            const file = e.dataTransfer.files[0];
            if (file && file.type.startsWith('image/')) {
                handleFileSelect(file);
                navigateTo('recognize');
            }
        });
    }

    document.getElementById('btnReupload')?.addEventListener('click', resetUpload);
    document.getElementById('previewImage')?.addEventListener('click', () => {
        if (state.currentImageBase64) showLightbox(state.currentImageBase64);
    });
}

function handleFileSelect(file) {
    if (!file.type.startsWith('image/')) {
        showToast('Please select an image file.', 'warning');
        return;
    }

    // Store the file for API upload (PlantNet uses multipart)
    state.currentImageFile = file;

    const reader = new FileReader();
    reader.onload = (e) => {
        state.currentImageBase64 = e.target.result;

        const preview = document.getElementById('uploadPreview');
        const placeholder = document.getElementById('uploadPlaceholder');
        const previewImg = document.getElementById('previewImage');

        if (preview && placeholder && previewImg) {
            previewImg.src = state.currentImageBase64;
            preview.style.display = 'block';
            placeholder.style.display = 'none';
        }

        const btn = document.getElementById('btnRecognize');
        if (btn) btn.disabled = false;
    };
    reader.readAsDataURL(file);
}

function resetUpload() {
    state.currentImageBase64 = null;
    state.currentImageFile = null;
    state.currentResults = null;

    const preview = document.getElementById('uploadPreview');
    const placeholder = document.getElementById('uploadPlaceholder');
    if (preview && placeholder) {
        preview.style.display = 'none';
        placeholder.style.display = '';
    }

    const btn = document.getElementById('btnRecognize');
    if (btn) btn.disabled = true;

    const resultsBody = document.getElementById('resultsBody');
    if (resultsBody) {
        resultsBody.innerHTML = `<div class="empty-state">
            <i class="fas fa-flask"></i><p>Waiting for recognition</p><span>Upload an image and click "Start Recognition"</span></div>`;
    }

    const resultCharts = document.getElementById('resultCharts');
    if (resultCharts) resultCharts.style.display = 'none';

    $$('input[type="file"]').forEach(input => { input.value = ''; });
}

// ═══════════════════════════════════════════════════════════
//  PLANTNET API via local proxy (sends base64, proxy handles multipart)
// ═══════════════════════════════════════════════════════════
async function recognizePlant(imageBase64) {
    const apiKey = state.settings.apiKey;
    if (!apiKey) throw new Error('Please configure your PlantNet API Key in Settings first.');

    // Send base64 to proxy - proxy converts to proper multipart for PlantNet
    let resp;
    try {
        resp = await fetch(`${PLANTNET.PROXY}/identify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                apiKey: apiKey,
                image: imageBase64,
                organ: 'auto',
                lang: 'zh',
            }),
        });
    } catch (netErr) {
        throw new Error('Cannot connect to the local server. Make sure start.bat or app.py is running and open http://127.0.0.1:5000/ (do not open index.html directly).');
    }

    if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const msg = typeof errData === 'string' ? errData : (errData.message || errData.error || '');
        if (resp.status === 401 || resp.status === 403)
            throw new Error(msg || 'Invalid API Key');
        if (resp.status === 429)
            throw new Error('Daily quota of 500 requests has been reached.');
        throw new Error(msg || `Recognition failed (HTTP ${resp.status})`);
    }

    const data = await resp.json();
    const plants = (data.results || []).slice(0, 10);

    if (plants.length === 0) {
        return {
            engine: 'cloud',
            engineLabel: 'Cloud PlantNet',
            results: [{ name: 'Unrecognized', score: 0, scientificName: '', family: '', genus: '', description: '' }],
        };
    }

    const mapped = plants.map(p => {
        const s = p.species || {};
        return {
            name: s.scientificNameWithoutAuthor || 'Unknown',
            commonNames: s.commonNames || [],
            scientificName: s.scientificNameWithoutAuthor || '',
            score: p.score || 0,
            family: s.family?.scientificName || '',
            genus: s.genus?.scientificName || '',
            description: p.gbif?.id ? `GBIF ID: ${p.gbif.id}` : '',
            gbifId: p.gbif?.id || null,
        };
    });

    return { engine: 'cloud', engineLabel: 'Cloud PlantNet', results: mapped, bestMatch: data.bestMatch || '' };
}

// ═══════════════════════════════════════════════════════════
//  Recognition Engine: Cloud PlantNet / Local YOLOv8 (switchable)
// ═══════════════════════════════════════════════════════════
const ENGINES = {
    cloud: { label: 'Cloud PlantNet', hint: 'Identify species (scientific / common name); requires PlantNet API Key and internet.' },
    local: { label: 'Local YOLOv8', hint: 'Local object detection, offline-ready without API key; outputs COCO 80 classes.' },
    auto: { label: 'Auto', hint: 'Uses Cloud PlantNet when API Key is set, otherwise falls back to Local YOLOv8.' },
};

/** Decide which engine to use based on preference, API Key, and local engine availability */
function resolveEngine() {
    const pref = state.settings.engine || 'auto';
    if (pref === 'local' || pref === 'cloud') return pref;
    // auto: prefer cloud if Key is set; otherwise use local if available, else cloud (shows Key prompt)
    if (state.settings.apiKey) return 'cloud';
    return state.localAvailable === false ? 'cloud' : 'local';
}

function updateEngineHint() {
    const sel = document.getElementById('engineSelect');
    const hint = document.getElementById('engineHint');
    const pref = state.settings.engine || 'auto';
    const localOff = state.localAvailable === false;

    if (sel) {
        sel.value = pref;
        const localOpt = sel.querySelector('option[value="local"]');
        if (localOpt) {
            localOpt.disabled = localOff;
            localOpt.textContent = localOff
                ? 'Local · YOLOv8 (ultralytics not installed)'
                : 'Local · YOLOv8 Detection';
        }
    }
    if (!hint) return;

    const cfg = ENGINES[pref] || ENGINES.auto;
    if (localOff) {
        hint.innerHTML = `${cfg.hint}<br><span style="color:#b45309;">⚠️ Local engine not detected (missing ultralytics): <code>pip install ultralytics</code></span>`;
        return;
    }
    hint.textContent = pref === 'auto'
        ? `${cfg.hint} (Active engine: ${ENGINES[resolveEngine()].label})`
        : cfg.hint;
}

/** Local YOLOv8 detection: adapt results to match cloud schema for shared rendering */
async function recognizeLocal(imageBase64) {
    let blob;
    try {
        blob = await (await fetch(imageBase64)).blob();
    } catch {
        throw new Error('Failed to read image, please upload again.');
    }

    const fd = new FormData();
    fd.append('image', blob, 'upload.jpg');
    fd.append('conf', '0.25');

    let resp;
    try {
        resp = await fetch('/api/detect', { method: 'POST', body: fd });
    } catch (netErr) {
        throw new Error('Cannot connect to the local server. Make sure start.bat or app.py is running and open http://127.0.0.1:5000/');
    }

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.success) {
        throw new Error(data.error || `Local detection failed (HTTP ${resp.status})`);
    }

    const dets = (data.detections || []).slice(0, 10);
    return {
        engine: 'local',
        engineLabel: 'Local YOLOv8',
        annotatedImage: data.image_base64 || '',
        inferenceTime: data.inference_time,
        bestMatch: '',
        results: dets.length
            ? dets.map(d => ({
                name: d.class,
                commonNames: [],
                scientificName: '',
                score: d.confidence,
                family: '',
                genus: '',
                description: `bbox: ${d.bbox.join(', ')}`,
            }))
            : [{ name: 'Unrecognized', score: 0 }],
    };
}

// ═══════════════════════════════════════════════════════════
//  RECOGNIZE FLOW
// ═══════════════════════════════════════════════════════════
function initRecognize() {
    document.getElementById('btnRecognize')?.addEventListener('click', startRecognition);

    const sel = document.getElementById('engineSelect');
    if (sel) {
        sel.addEventListener('change', () => {
            state.settings.engine = sel.value;
            saveSettings();
            updateEngineHint();
        });
    }
    updateEngineHint();
}

async function startRecognition() {
    if (!state.currentImageBase64) {
        showToast('Please upload a plant image first.', 'warning');
        return;
    }
    if (state.isRecognizing) return;

    const engine = resolveEngine();
    if (engine === 'cloud' && !state.settings.apiKey) {
        showToast('Cloud recognition requires a PlantNet API Key, or switch the engine to Local.', 'warning');
        navigateTo('settings');
        return;
    }
    if (engine === 'local' && state.localAvailable === false) {
        showToast('Local engine not installed: run pip install ultralytics and restart the server.', 'error');
        return;
    }

    state.isRecognizing = true;
    showLoading(engine === 'local' ? 'Running local detection...' : 'Recognizing plant...');

    try {
        const result = engine === 'local'
            ? await recognizeLocal(state.currentImageBase64)
            : await recognizePlant(state.currentImageBase64);
        state.currentResults = result;
        displayResults(result);
        saveToHistory(result);
        updateDashboard();
        showToast(engine === 'local' ? 'Local detection complete!' : 'Recognition complete!', 'success');
    } catch (err) {
        console.error('Recognition error:', err);
        showToast(`Recognition failed: ${err.message}`, 'error');
    } finally {
        state.isRecognizing = false;
        hideLoading();
    }
}

function displayResults(result) {
    const resultsBody = document.getElementById('resultsBody');
    if (!resultsBody) return;

    const plants = result.results || [];

    if (plants.length === 0 || plants[0].name === 'Unrecognized') {
        resultsBody.innerHTML = `<div class="empty-state">
            <i class="fas fa-question-circle"></i><p>No plant recognized</p><span>Please try a clearer photo</span></div>`;
        return;
    }

    const bestMatch = result.bestMatch || '';
    const engineLabel = result.engineLabel || (result.engine === 'local' ? 'Local YOLOv8' : 'Cloud PlantNet');
    const timeText = (result.inferenceTime != null) ? ` · ${result.inferenceTime}s` : '';

    resultsBody.innerHTML = `
        <div style="display:flex;justify-content:center;padding:2px 0 8px;">
            <span style="font-size:12px;padding:3px 12px;border-radius:12px;background:#f1f5f9;color:#64748b;border:1px solid #e2e8f0;">
                <i class="fas fa-microchip"></i> Engine: ${engineLabel}${timeText}
            </span>
        </div>
        ${result.annotatedImage ? `<div style="padding:2px 0 10px;text-align:center;">
            <img src="${result.annotatedImage}" alt="Annotated detection" style="max-width:100%;max-height:240px;border-radius:10px;border:1px solid #e2e8f0;">
            <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Local model annotation</div>
        </div>` : ''}
        ${bestMatch ? `<div style="padding:4px 0 8px;font-size:14px;color:var(--primary);font-weight:600;text-align:center;">
            <i class="fas fa-star"></i> Best match: ${bestMatch}</div>` : ''}
        ${plants.map((plant, i) => {
            const rankClass = i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : 'rank-other';
            const score = (plant.score * 100).toFixed(1);
            const fillClass = score >= 80 ? 'fill-high' : score >= 50 ? 'fill-mid' : 'fill-low';
            const cn = (plant.commonNames || []).slice(0, 2).join(', ');
            const detail = [cn, plant.family ? `Family: ${plant.family}` : '', plant.genus ? `Genus: ${plant.genus}` : ''].filter(Boolean).join(' | ');
            return `
            <div class="result-item ${i === 0 ? 'top-match' : ''}" data-index="${i}">
                <div class="result-rank ${rankClass}">${i + 1}</div>
                <div class="result-name">
                    ${plant.name}
                    ${cn ? `<span style="display:block;font-size:11px;color:var(--primary);">${cn}</span>` : ''}
                </div>
                <div class="result-score-bar">
                    <div class="result-score-fill ${fillClass}" style="width:${score}%"></div>
                </div>
                <div class="result-score-text">${score}%</div>
            </div>
            ${detail ? `<div class="baike-info">${detail}</div>` : ''}
            ${plant.gbifId ? `<div class="baike-info"><a href="https://www.gbif.org/species/${plant.gbifId}" target="_blank">GBIF Species Details →</a></div>` : ''}
        `;
        }).join('')}
    `;

    renderResultCharts(plants);

    $$('.result-item', resultsBody).forEach(item => {
        item.addEventListener('click', () => {
            showPlantDetail(plants[parseInt(item.dataset.index)]);
        });
    });
}

function renderResultCharts(plants) {
    const container = document.getElementById('resultCharts');
    if (!container) return;
    container.style.display = 'grid';

    destroyChart('chartConfidence');
    destroyChart('chartMatchBar');

    const labels = plants.map(p => p.name || 'Unknown');
    const scores = plants.map(p => p.score * 100);
    const bgColors = CHART_COLORS.slice(0, plants.length);

    // 1. Confidence Doughnut
    new Chart(document.getElementById('chartConfidence'), {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{
                data: scores,
                backgroundColor: bgColors.map(c => c + 'CC'),
                borderColor: bgColors,
                borderWidth: 2,
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { padding: 16, usePointStyle: true, font: { size: 10 } } },
                title: { display: true, text: 'AI Confidence', font: { size: 13, weight: '600' } },
            },
        },
    });

    // 2. Bar Chart
    new Chart(document.getElementById('chartMatchBar'), {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'Confidence (%)',
                data: scores,
                backgroundColor: bgColors.map(c => c + '99'),
                borderColor: bgColors,
                borderWidth: 1, borderRadius: 6,
            }],
        },
        options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            scales: { x: { max: 100, ticks: { callback: v => v + '%' } }, y: { grid: { display: false } } },
            plugins: { legend: { display: false } },
        },
    });
}

function showPlantDetail(plant) {
    const detailBody = document.getElementById('detailBody');
    const modal = document.getElementById('detailModal');
    if (!detailBody || !modal) return;

    const score = (plant.score * 100).toFixed(1);
    const scoreColor = score >= 80 ? 'var(--green)' : score >= 50 ? 'var(--amber)' : 'var(--rose)';
    const cn = (plant.commonNames || []).join(', ');

    detailBody.innerHTML = `
        <div style="text-align:center;margin-bottom:20px;">
            <div style="font-size:56px;margin-bottom:8px;">🌿</div>
            <h2 style="font-size:24px;">${plant.scientificName || plant.name}</h2>
            ${cn ? `<p style="color:var(--text-secondary);font-size:14px;">Common name: ${cn}</p>` : ''}
            <div style="display:inline-block;padding:6px 20px;border-radius:20px;font-weight:700;font-size:18px;margin-top:8px;
                background:${score >= 80 ? 'var(--green-pale)' : score >= 50 ? 'var(--amber-pale)' : 'var(--rose-pale)'};
                color:${scoreColor};">
                Confidence: ${score}%
            </div>
        </div>
        <div style="background:var(--bg-input);border-radius:12px;padding:20px;margin-bottom:16px;">
            <h4 style="margin-bottom:12px;"><i class="fas fa-sitemap"></i> Taxonomy</h4>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:14px;">
                <div><span style="color:var(--text-muted);">Family:</span> ${plant.family || 'Unknown'}</div>
                <div><span style="color:var(--text-muted);">Genus:</span> ${plant.genus || 'Unknown'}</div>
                <div><span style="color:var(--text-muted);">Scientific Name:</span> <i>${plant.scientificName || 'Unknown'}</i></div>
            </div>
        </div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            ${plant.gbifId ? `<a href="https://www.gbif.org/species/${plant.gbifId}" target="_blank" class="btn-primary"><i class="fas fa-database"></i> GBIF Database</a>` : ''}
            <a href="https://www.google.com/search?q=${encodeURIComponent(plant.scientificName || plant.name)}+plant" target="_blank" class="btn-outline"><i class="fas fa-search"></i> Search</a>
            <a href="https://baike.baidu.com/item/${encodeURIComponent(plant.name)}" target="_blank" class="btn-outline"><i class="fas fa-book"></i> Baidu Baike</a>
            <button class="btn-outline" onclick="document.getElementById('detailModal').classList.remove('active')">Close</button>
        </div>
    `;

    modal.classList.add('active');
}

// ═══════════════════════════════════════════════════════════
//  HISTORY MANAGEMENT
// ═══════════════════════════════════════════════════════════
function getHistory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.HISTORY) || '[]'); }
    catch { return []; }
}

function saveHistory(history) {
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history));
}

function saveToHistory(result) {
    const history = getHistory();
    const plants = result.results || [];
    const topPlant = plants[0] || {};

    const entry = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        timestamp: new Date().toISOString(),
        imageBase64: state.currentImageBase64?.split(',')[1] || state.currentImageBase64,
        topMatch: topPlant.name || 'Unknown',
        topScore: topPlant.score || 0,
        results: plants.map(p => ({
            name: p.name || 'Unknown',
            score: p.score || 0,
            scientificName: p.scientificName || '',
            family: p.family || '',
            genus: p.genus || '',
            description: p.description || '',
            commonNames: p.commonNames || [],
            gbifId: p.gbifId || null,
        })),
    };

    history.unshift(entry);
    if (history.length > 500) history.length = 500;
    saveHistory(history);
    saveEncyclopediaFromResult(plants);

    const badge = document.getElementById('notificationBadge');
    if (badge) badge.textContent = (parseInt(badge.textContent) || 0) + 1;
}

function initHistory() {
    document.getElementById('historySearch')?.addEventListener('input', debounce(renderHistory, 300));
    document.getElementById('historySort')?.addEventListener('change', renderHistory);
    document.getElementById('btnClearHistory')?.addEventListener('click', () => {
        if (confirm('Are you sure you want to clear all recognition history? This action cannot be undone.')) {
            localStorage.removeItem(STORAGE_KEYS.HISTORY);
            renderHistory();
            updateDashboard();
            showToast('History cleared', 'info');
        }
    });
    document.getElementById('btnExportHistory')?.addEventListener('click', exportHistory);
}

function renderHistory() {
    const container = document.getElementById('timelineItems');
    const searchTerm = (document.getElementById('historySearch')?.value || '').toLowerCase();
    const sortBy = document.getElementById('historySort')?.value || 'newest';
    if (!container) return;

    let history = getHistory();

    if (searchTerm) {
        history = history.filter(h =>
            h.topMatch.toLowerCase().includes(searchTerm) ||
            h.results.some(r => r.name.toLowerCase().includes(searchTerm))
        );
    }

    switch (sortBy) {
        case 'oldest': history.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)); break;
        case 'confidence': history.sort((a, b) => b.topScore - a.topScore); break;
        case 'name': history.sort((a, b) => a.topMatch.localeCompare(b.topMatch, 'zh')); break;
    }

    if (history.length === 0) {
        container.innerHTML = `<div class="empty-state">
            <i class="fas fa-history"></i><p>No recognition history yet</p><span>Records will appear here after you identify plants</span></div>`;
        document.getElementById('historyPagination').style.display = 'none';
        return;
    }

    const pageSize = 10;
    const totalPages = Math.ceil(history.length / pageSize);
    const currentPage = Math.min(state.historyPage || 1, totalPages);
    state.historyPage = currentPage;
    const start = (currentPage - 1) * pageSize;
    const pageHistory = history.slice(start, start + pageSize);

    container.innerHTML = pageHistory.map(h => {
        const date = new Date(h.timestamp);
        const dateStr = date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
        const timeStr = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        const score = (h.topScore * 100).toFixed(1);
        const scoreClass = score >= 80 ? 'score-high' : score >= 50 ? 'score-mid' : 'score-low';
        const matchTags = h.results.slice(0, 3).map(r =>
            `<span class="timeline-match-tag">${r.name} (${(r.score*100).toFixed(0)}%)</span>`
        ).join('');

        return `
        <div class="timeline-item" data-id="${h.id}">
            <div class="timeline-date"><i class="fas fa-calendar"></i> ${dateStr} ${timeStr}</div>
            <div class="timeline-content">
                <div class="timeline-thumb">
                    <div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:var(--bg-main);font-size:24px;">🌿</div>
                </div>
                <div class="timeline-details">
                    <div class="timeline-plant-name">${h.topMatch}</div>
                    <div class="timeline-matches">${matchTags}</div>
                </div>
                <div class="timeline-score">
                    <span class="timeline-score-value" style="color:${score >= 80 ? 'var(--green)' : score >= 50 ? 'var(--amber)' : 'var(--rose)'}">${score}%</span>
                    <span class="timeline-score-label">Confidence</span>
                </div>
            </div>
        </div>`;
    }).join('');

    // Click handlers for detail modal
    $$('.timeline-item', container).forEach(item => {
        item.addEventListener('click', () => {
            const id = item.dataset.id;
            const entry = history.find(h => h.id === id);
            if (entry && entry.results.length > 0) {
                const r = entry.results[0];
                showPlantDetail({
                    name: r.name,
                    score: r.score,
                    scientificName: r.scientificName || '',
                    family: r.family || '',
                    genus: r.genus || '',
                    description: r.description || '',
                });
            }
        });
    });

    // Pagination
    const pagDiv = document.getElementById('historyPagination');
    if (pagDiv) {
        pagDiv.style.display = totalPages > 1 ? 'flex' : 'none';
        const pageInfo = document.getElementById('pageInfo');
        if (pageInfo) pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
        document.getElementById('btnPrevPage').disabled = currentPage <= 1;
        document.getElementById('btnNextPage').disabled = currentPage >= totalPages;
    }

    document.getElementById('btnPrevPage').onclick = () => {
        if (state.historyPage > 1) { state.historyPage--; renderHistory(); }
    };
    document.getElementById('btnNextPage').onclick = () => {
        if (state.historyPage < Math.ceil(getHistory().length / 10)) { state.historyPage++; renderHistory(); }
    };
}

function exportHistory() {
    const history = getHistory();
    const exportData = history.map(h => ({ ...h, imageBase64: '[image data omitted]' }));
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `plantvision-history-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('History exported', 'success');
}

// ═══════════════════════════════════════════════════════════
//  ENCYCLOPEDIA
// ═══════════════════════════════════════════════════════════
function getEncyclopedia() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.ENCYCLOPEDIA) || '{}'); }
    catch { return {}; }
}

function saveEncyclopedia(data) {
    localStorage.setItem(STORAGE_KEYS.ENCYCLOPEDIA, JSON.stringify(data));
}

function saveEncyclopediaFromResult(plants) {
    const encyclopedia = getEncyclopedia();
    plants.forEach(plant => {
        const name = plant.name;
        if (!name || name === 'Unrecognized') return;
        if (!encyclopedia[name] || encyclopedia[name].score < plant.score) {
            encyclopedia[name] = {
                name,
                score: plant.score,
                scientificName: plant.scientificName || '',
                family: plant.family || '',
                genus: plant.genus || '',
                description: plant.description || '',
                addedAt: new Date().toISOString(),
            };
        }
    });
    saveEncyclopedia(encyclopedia);
}

function initEncyclopedia() {
    document.getElementById('encyclopediaSearch')?.addEventListener('input', debounce(renderEncyclopedia, 300));
}

function renderEncyclopedia() {
    const grid = document.getElementById('encyclopediaGrid');
    if (!grid) return;

    const encyclopedia = getEncyclopedia();
    const searchTerm = (document.getElementById('encyclopediaSearch')?.value || '').toLowerCase();
    let entries = Object.values(encyclopedia);

    if (searchTerm) {
        entries = entries.filter(e =>
            e.name.toLowerCase().includes(searchTerm) ||
            (e.scientificName || '').toLowerCase().includes(searchTerm)
        );
    }

    entries.sort((a, b) => b.score - a.score);

    if (entries.length === 0) {
        grid.innerHTML = `<div class="empty-state">
            <i class="fas fa-book"></i><p>No encyclopedia entries yet</p><span>Species will be added automatically after recognition</span></div>`;
        return;
    }

    grid.innerHTML = entries.map(e => {
        const score = (e.score * 100).toFixed(1);
        const scoreClass = score >= 80 ? 'score-high' : score >= 50 ? 'score-mid' : 'score-low';
        const desc = [
            e.scientificName ? `Scientific Name: ${e.scientificName}` : '',
            e.family ? `Family: ${e.family}` : '',
            e.genus ? `Genus: ${e.genus}` : '',
            e.description || '',
        ].filter(Boolean).join(' | ');

        return `
        <div class="encyclopedia-card">
            <div class="encyclopedia-card-image" style="display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,var(--primary-paler),var(--teal-pale));font-size:64px;">🌿</div>
            <div class="encyclopedia-card-body">
                <h4>${e.name}</h4>
                <p>${desc || 'No detailed description available'}</p>
                <div class="encyclopedia-card-footer">
                    <span class="score-badge ${scoreClass}">Confidence ${score}%</span>
                    <a href="https://baike.baidu.com/item/${encodeURIComponent(e.name)}" target="_blank">📖 Encyclopedia →</a>
                </div>
            </div>
        </div>`;
    }).join('');
}

// ═══════════════════════════════════════════════════════════
//  ANALYTICS - 7+ Visualization Charts
// ═══════════════════════════════════════════════════════════
let analyticsCharts = {};

function initAnalytics() {
    document.getElementById('chartTypeSelector')?.addEventListener('change', () => renderCategoryDistribution());
    $$('.period-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            $$('.period-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderAccuracyTrend();
        });
    });
}

function renderAllAnalytics() {
    renderCategoryDistribution();
    renderTraitsRadar();
    renderAccuracyTrend();
    renderMonthlyHeat();
    renderFreqRank();
    renderTimeDistribution();
    renderScoreHistogram();
    updateStatsSummary();
}

function destroyChart(canvasId) {
    const chart = analyticsCharts[canvasId];
    if (chart) { chart.destroy(); delete analyticsCharts[canvasId]; return; }
    const canvas = document.getElementById(canvasId);
    if (canvas) { const existing = Chart.getChart(canvas); if (existing) existing.destroy(); }
}

// 1. Category Distribution
function renderCategoryDistribution() {
    destroyChart('chartCategoryDist');
    const canvas = document.getElementById('chartCategoryDist');
    if (!canvas) return;

    const history = getHistory();
    if (history.length === 0) return;

    const categories = {};
    const keywords = {
        'Flowering Plants': ['flower', 'rose', 'peony', 'chrysanthemum', 'orchid', 'plum', 'lotus', 'lily', 'tulip', 'cherry', 'jasmine', 'azalea'],
        'Trees': ['tree', 'pine', 'cypress', 'willow', 'poplar', 'banyan', 'maple', 'ginkgo', 'camphor', 'fir', 'birch', 'oak'],
        'Herbaceous Plants': ['grass', 'herb', 'reed', 'bamboo', 'rice', 'wheat', 'mugwort'],
        'Fruits & Vegetables': ['fruit', 'melon', 'berry', 'peach', 'plum', 'apricot', 'pear', 'apple', 'grape', 'persimmon', 'orange', 'vegetable', 'bean', 'pepper'],
        'Succulents & Cacti': ['succulent', 'cactus', 'aloe', 'haworthia', 'sedum'],
        'Ferns & Mosses': ['fern', 'maidenhair', 'moss'],
        'Aquatic Plants': ['lotus', 'water lily', 'duckweed', 'algae', 'aquatic'],
    };

    history.forEach(h => {
        const name = h.topMatch;
        let cat = 'Other Plants';
        for (const [c, kws] of Object.entries(keywords)) {
            if (kws.some(kw => name.includes(kw))) { cat = c; break; }
        }
        categories[cat] = (categories[cat] || 0) + 1;
    });

    const labels = Object.keys(categories);
    const data = Object.values(categories);
    const type = document.getElementById('chartTypeSelector')?.value || 'doughnut';

    analyticsCharts.chartCategoryDist = new Chart(canvas, {
        type,
        data: {
            labels,
            datasets: [{
                data,
                backgroundColor: CHART_COLORS.slice(0, labels.length).map(c => c + 'CC'),
                borderColor: CHART_COLORS.slice(0, labels.length),
                borderWidth: 2,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'right', labels: { padding: 14, usePointStyle: true, pointStyleWidth: 8, font: { size: 12 } } },
                title: { display: true, text: 'Recognized Plant Category Distribution', font: { size: 13, weight: '600' } },
            },
        },
    });
}

// 2. Plant Traits Radar
function renderTraitsRadar() {
    destroyChart('chartTraitsRadar');
    const canvas = document.getElementById('chartTraitsRadar');
    if (!canvas) return;

    const history = getHistory();
    if (history.length === 0) return;

    const encyclopedia = getEncyclopedia();
    const uniqueNames = new Set(history.map(h => h.topMatch));
    const avgScore = history.reduce((s, h) => s + h.topScore, 0) / history.length;
    const hasFamily = Object.values(encyclopedia).filter(e => e.family).length;
    const months = new Set(history.map(h => new Date(h.timestamp).getMonth()));

    const traits = {
        'Accuracy': Math.round(avgScore * 100),
        'Data Richness': Math.min(100, history.length * 2),
        'Species Diversity': Math.min(100, uniqueNames.size * 5),
        'Recognition Frequency': Math.min(100, history.length),
        'Taxonomy Completeness': Object.keys(encyclopedia).length > 0 ? Math.round((hasFamily / Object.keys(encyclopedia).length) * 100) : 0,
        'Seasonal Coverage': Math.round((months.size / 12) * 100),
    };

    analyticsCharts.chartTraitsRadar = new Chart(canvas, {
        type: 'radar',
        data: {
            labels: Object.keys(traits),
            datasets: [{
                label: 'Current Data Overview',
                data: Object.values(traits),
                backgroundColor: 'rgba(59,130,246,0.15)',
                borderColor: '#0B6E4F',
                borderWidth: 2,
                pointBackgroundColor: '#0B6E4F',
                pointBorderColor: '#fff',
                pointBorderWidth: 2,
                pointRadius: 5,
                pointHoverRadius: 7,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                r: {
                    beginAtZero: true, max: 100,
                    ticks: { stepSize: 20, backdropColor: 'transparent', font: { size: 10 } },
                    grid: { color: '#DFE8E3' },
                    angleLines: { color: '#DFE8E3' },
                    pointLabels: { font: { size: 12, weight: '500' } },
                },
            },
            plugins: { legend: { display: true, position: 'bottom' } },
        },
    });
}

// 3. Accuracy Trend
function renderAccuracyTrend() {
    destroyChart('chartAccuracyTrend');
    const canvas = document.getElementById('chartAccuracyTrend');
    if (!canvas) return;

    const history = getHistory();
    if (history.length === 0) return;

    const activeBtn = document.querySelector('.period-btn.active');
    const days = parseInt(activeBtn?.dataset?.period || '7');
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - days);
    const filtered = history.filter(h => new Date(h.timestamp) >= cutoff);
    const byDay = {};

    for (let i = 0; i < days; i++) {
        const d = new Date(); d.setDate(d.getDate() - i);
        byDay[d.toISOString().slice(0, 10)] = { scores: [], count: 0 };
    }

    filtered.forEach(h => {
        const key = h.timestamp.slice(0, 10);
        if (byDay[key]) { byDay[key].scores.push(h.topScore * 100); byDay[key].count++; }
    });

    const sortedDays = Object.keys(byDay).sort();

    analyticsCharts.chartAccuracyTrend = new Chart(canvas, {
        type: 'line',
        data: {
            labels: sortedDays.map(d => d.slice(5)),
            datasets: [
                {
                    label: 'Avg Confidence (%)',
                    data: sortedDays.map(d => {
                        const arr = byDay[d].scores;
                        return arr.length > 0 ? (arr.reduce((a, b) => a + b, 0) / arr.length) : null;
                    }),
                    borderColor: '#0B6E4F', backgroundColor: 'rgba(11,110,79,0.08)',
                    fill: true, tension: 0.4,
                    pointBackgroundColor: '#0B6E4F', pointBorderColor: '#fff',
                    pointBorderWidth: 2, pointRadius: 4, pointHoverRadius: 6,
                    yAxisID: 'y',
                },
                {
                    label: 'Recognitions', data: sortedDays.map(d => byDay[d].count),
                    type: 'bar', backgroundColor: 'rgba(20,184,166,0.3)',
                    borderColor: '#3DA87A', borderWidth: 1, borderRadius: 4,
                    yAxisID: 'y1', order: 1,
                },
            ],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                y: { type: 'linear', position: 'left', min: 0, max: 100, ticks: { callback: v => v + '%' }, grid: { color: '#ECF2EE' }, title: { display: true, text: 'Confidence', font: { size: 11 } } },
                y1: { type: 'linear', position: 'right', min: 0, ticks: { stepSize: 1 }, grid: { display: false }, title: { display: true, text: 'Count', font: { size: 11 } } },
                x: { grid: { display: false } },
            },
            plugins: { legend: { position: 'top', labels: { usePointStyle: true } } },
        },
    });
}

// 4. Monthly Heatmap
function renderMonthlyHeat() {
    destroyChart('chartMonthlyHeat');
    const canvas = document.getElementById('chartMonthlyHeat');
    if (!canvas) return;

    const history = getHistory();
    if (history.length === 0) return;

    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const byMonth = new Array(12).fill(0);
    history.forEach(h => { byMonth[new Date(h.timestamp).getMonth()]++; });

    const maxCount = Math.max(...byMonth, 1);
    const bgColors = byMonth.map(count => {
        const intensity = count / maxCount;
        return `rgba(${Math.round(59 - intensity*30)},${Math.round(130 - intensity*40)},${Math.round(246 - intensity*60)},0.85)`;
    });

    analyticsCharts.chartMonthlyHeat = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: monthNames,
            datasets: [{
                label: 'Recognitions', data: byMonth,
                backgroundColor: bgColors,
                borderColor: bgColors.map(c => c.replace('0.85', '1')),
                borderWidth: 1, borderRadius: 6,
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${ctx.raw} recognitions` } } },
            scales: { y: { beginAtZero: true, ticks: { stepSize: 1 }, grid: { color: '#ECF2EE' } }, x: { grid: { display: false } } },
        },
    });
}

// 5. Frequency Ranking
function renderFreqRank() {
    destroyChart('chartFreqRank');
    const canvas = document.getElementById('chartFreqRank');
    if (!canvas) return;

    const history = getHistory();
    if (history.length === 0) return;

    const freq = {};
    history.forEach(h => { freq[h.topMatch] = (freq[h.topMatch] || 0) + 1; });
    const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 10);

    analyticsCharts.chartFreqRank = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: sorted.map(e => e[0]),
            datasets: [{
                label: 'Recognitions', data: sorted.map(e => e[1]),
                backgroundColor: CHART_COLORS.slice(0, sorted.length).map(c => c + 'AA'),
                borderColor: CHART_COLORS.slice(0, sorted.length), borderWidth: 1, borderRadius: 6,
            }],
        },
        options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { ticks: { stepSize: 1 }, grid: { color: '#ECF2EE' } }, y: { grid: { display: false } } },
        },
    });
}

// 6. Time of Day Distribution
function renderTimeDistribution() {
    destroyChart('chartTimeDistribution');
    const canvas = document.getElementById('chartTimeDistribution');
    if (!canvas) return;

    const history = getHistory();
    if (history.length === 0) return;

    const hourLabels = ['0-2h','2-4h','4-6h','6-8h','8-10h','10-12h','12-14h','14-16h','16-18h','18-20h','20-22h','22-24h'];
    const byHour = new Array(12).fill(0);
    history.forEach(h => { byHour[Math.floor(new Date(h.timestamp).getHours() / 2)]++; });

    analyticsCharts.chartTimeDistribution = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: hourLabels,
            datasets: [{
                label: 'Recognitions', data: byHour,
                backgroundColor: ['rgba(30,64,175,0.7)','rgba(30,64,175,0.55)','rgba(59,130,246,0.7)','rgba(59,130,246,0.85)','rgba(96,165,250,0.8)','rgba(96,165,250,0.9)','rgba(20,184,166,0.8)','rgba(20,184,166,0.7)','rgba(34,197,94,0.7)','rgba(99,102,241,0.7)','rgba(139,92,246,0.65)','rgba(30,64,175,0.6)'],
                borderColor: ['#07452F','#07452F','#0B6E4F','#0B6E4F','#3DA87A','#3DA87A','#38B2AC','#38B2AC','#48BB78','#667EEA','#805AD5','#07452F'],
                borderWidth: 1, borderRadius: 6,
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { ticks: { stepSize: 1 }, grid: { color: '#ECF2EE' } }, x: { grid: { display: false } } },
        },
    });
}

// 7. Score Histogram
function renderScoreHistogram() {
    destroyChart('chartScoreHistogram');
    const canvas = document.getElementById('chartScoreHistogram');
    if (!canvas) return;

    const history = getHistory();
    if (history.length === 0) return;

    const bins = ['0-10%','10-20%','20-30%','30-40%','40-50%','50-60%','60-70%','70-80%','80-90%','90-100%'];
    const counts = new Array(10).fill(0);
    history.forEach(h => { counts[Math.min(Math.floor(h.topScore * 100 / 10), 9)]++; });

    const histColors = counts.map((_, i) => {
        const t = i / 9;
        return `rgba(${Math.round(239 - t*217)},${Math.round(68 + t*130)},${Math.round(68 - t*20)},0.8)`;
    });

    analyticsCharts.chartScoreHistogram = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: bins,
            datasets: [{
                label: 'Frequency', data: counts,
                backgroundColor: histColors,
                borderColor: histColors.map(c => c.replace('0.8', '1')),
                borderWidth: 1, borderRadius: 4,
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${ctx.raw} times` } } },
            scales: { y: { ticks: { stepSize: 1 }, grid: { color: '#ECF2EE' } }, x: { grid: { display: false } } },
        },
    });
}

function updateStatsSummary() {
    const history = getHistory();
    if (history.length === 0) return;

    const scores = history.map(h => h.topScore * 100);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const max = Math.max(...scores), min = Math.min(...scores);
    const unique = new Set(history.map(h => h.topMatch)).size;
    const freq = {};
    history.forEach(h => { freq[h.topMatch] = (freq[h.topMatch] || 0) + 1; });
    const favorite = Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0] || '--';

    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setText('sumTotal', history.length);
    setText('sumAvgConf', avg.toFixed(1) + '%');
    setText('sumMaxConf', max.toFixed(1) + '%');
    setText('sumMinConf', min.toFixed(1) + '%');
    setText('sumUnique', unique);
    setText('sumFavorite', favorite);
}

// ═══════════════════════════════════════════════════════════
//  DASHBOARD
// ═══════════════════════════════════════════════════════════
function updateDashboard() {
    const history = getHistory();
    const totalScans = history.length;
    const successScans = history.filter(h => h.results.length > 0).length;
    const successRate = totalScans > 0 ? Math.round((successScans / totalScans) * 100) : 0;
    const uniquePlants = new Set(history.map(h => h.topMatch)).size;
    const scores = history.map(h => h.topScore * 100);
    const topAccuracy = scores.length > 0 ? Math.max(...scores).toFixed(1) : 0;

    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setText('statTotalScans', totalScans);
    setText('statSuccessRate', successRate + '%');
    setText('statUniquePlants', uniquePlants);
    setText('statTopAccuracy', topAccuracy + '%');

    // Recent list
    const recentList = document.getElementById('recentList');
    if (recentList) {
        const recent = history.slice(0, 6);
        if (recent.length === 0) {
            recentList.innerHTML = `<div class="empty-state"><i class="fas fa-inbox"></i><p>No recognition records yet</p><span>Upload a plant image to get started</span></div>`;
        } else {
            recentList.innerHTML = recent.map(h => {
                const score = (h.topScore * 100).toFixed(1);
                const scoreClass = score >= 80 ? 'score-high' : score >= 50 ? 'score-mid' : 'score-low';
                const date = new Date(h.timestamp).toLocaleDateString('zh-CN');
                return `
                <div class="recent-item" data-id="${h.id}">
                    <div class="recent-thumb"><div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:var(--bg-main);font-size:20px;">🌿</div></div>
                    <div class="recent-info">
                        <div class="recent-name">${h.topMatch}</div>
                        <div class="recent-meta"><span>${date}</span><span>${h.results.length} results</span></div>
                    </div>
                    <span class="recent-score ${scoreClass}">${score}%</span>
                </div>`;
            }).join('');

            $$('.recent-item', recentList).forEach(item => {
                item.addEventListener('click', () => {
                    const entry = history.find(h => h.id === item.dataset.id);
                    if (entry && entry.results.length > 0) {
                        const r = entry.results[0];
                        showPlantDetail({
                            name: r.name, score: r.score,
                            scientificName: r.scientificName || '',
                            family: r.family || '', genus: r.genus || '',
                            description: r.description || '',
                        });
                    }
                });
            });
        }
    }

    document.getElementById('btnClearRecent').onclick = () => {
        if (confirm('Are you sure you want to clear all recognition history?')) {
            localStorage.removeItem(STORAGE_KEYS.HISTORY);
            updateDashboard();
            showToast('History cleared', 'info');
        }
    };

    renderDashboardTrend();
}

function renderDashboardTrend() {
    destroyChart('chartDashboardTrend');
    const canvas = document.getElementById('chartDashboardTrend');
    if (!canvas) return;

    const history = getHistory();
    const days = 7;
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - days);
    const byDay = {};
    for (let i = 0; i < days; i++) {
        const d = new Date(); d.setDate(d.getDate() - i);
        byDay[d.toISOString().slice(0, 10)] = 0;
    }
    history.forEach(h => {
        const key = h.timestamp.slice(0, 10);
        if (byDay[key] !== undefined) byDay[key]++;
    });

    const sorted = Object.keys(byDay).sort();
    analyticsCharts.chartDashboardTrend = new Chart(canvas, {
        type: 'line',
        data: {
            labels: sorted.map(d => d.slice(5)),
            datasets: [{
                label: 'Recognitions', data: sorted.map(d => byDay[d]),
                borderColor: '#0B6E4F', backgroundColor: 'rgba(11,110,79,0.08)',
                fill: true, tension: 0.4,
                pointBackgroundColor: '#0B6E4F', pointBorderColor: '#fff',
                pointBorderWidth: 2, pointRadius: 4, pointHoverRadius: 6,
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, ticks: { stepSize: 1 }, grid: { color: '#ECF2EE' } }, x: { grid: { display: false } } },
        },
    });
}

// ═══════════════════════════════════════════════════════════
//  SETTINGS (Pl@ntNet - Simple API Key)
// ═══════════════════════════════════════════════════════════
function loadSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS));
        if (saved) state.settings = { ...state.settings, ...saved };
    } catch { /* defaults */ }

    const apiKeyEl = document.getElementById('apiKey');
    if (apiKeyEl) apiKeyEl.value = state.settings.apiKey;
}

function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
    try { updateEngineHint(); } catch { /* DOM may not be ready during initialization */ }
}

function updateApiStatusUI() {
    const dot = document.querySelector('.status-dot');
    const text = document.querySelector('.status-text');
    const badge = document.getElementById('apiConfigStatus');
    const ok = !!state.settings.apiKey;
    if (dot) dot.classList.toggle('connected', ok);
    if (text) text.textContent = ok ? 'API Configured' : 'API Not Configured';
    if (badge) {
        badge.textContent = ok ? 'Configured' : 'Not Configured';
        badge.style.background = ok ? 'var(--green-pale)' : 'var(--rose-pale)';
        badge.style.color = ok ? 'var(--green)' : 'var(--rose)';
    }
}

// ─── Server Connectivity Check ───────────────────────────
// Opening index.html directly (file://) blocks API requests; show a clear hint
function showServiceBanner(message) {
    if (document.getElementById('serviceBanner')) return;
    const bar = document.createElement('div');
    bar.id = 'serviceBanner';
    bar.style.cssText = [
        'position:fixed', 'top:0', 'left:0', 'right:0', 'z-index:9999',
        'background:#E53E3E', 'color:#fff', 'padding:10px 16px',
        'font-size:14px', 'line-height:1.6', 'box-shadow:0 2px 8px rgba(0,0,0,.25)',
    ].join(';');
    bar.innerHTML = message;
    document.body.appendChild(bar);
    document.body.style.paddingTop = '52px';
}

async function checkServiceHealth() {
    if (IS_FILE_PROTOCOL) {
        showServiceBanner(
            '⚠️ Opened HTML file directly (file://); API calls are blocked.<br>' +
            'Please run <b>start.bat</b> (or <code>python app.py</code>), then visit ' +
            '<b>http://127.0.0.1:5000/</b>。'
        );
        return false;
    }
    try {
        const resp = await fetch('/api/health', { cache: 'no-store' });
        if (!resp.ok) throw new Error(String(resp.status));
        const info = await resp.json().catch(() => ({}));
        state.localAvailable = !!(info.engines && info.engines.local_yolo);
        updateEngineHint();
        return true;
    } catch (err) {
        showServiceBanner(
            '⚠️ Cannot connect to local server (/api/health).<br>' +
            'Please ensure the server is running and open: <b>http://127.0.0.1:5000/</b>'
        );
        return false;
    }
}

function initSettings() {
    document.getElementById('btnSaveConfig')?.addEventListener('click', () => {
        state.settings.apiKey = document.getElementById('apiKey')?.value?.trim() || '';
        saveSettings();
        updateApiStatusUI();
        showToast('Settings saved', 'success');
    });

    document.getElementById('btnTestApi')?.addEventListener('click', async () => {
        const apiKey = document.getElementById('apiKey')?.value?.trim() || state.settings.apiKey;
        if (!apiKey) {
            showToast('Please enter your PlantNet API Key first.', 'warning');
            return;
        }

        try {
            showLoading('Testing connection...');

            const resp = await fetch(`${PLANTNET.PROXY}/test`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ apiKey }),
            });

            hideLoading();

            if (resp.ok) {
                state.settings.apiKey = apiKey;
                saveSettings();
                updateApiStatusUI();
                showToast('API connected! 500 free requests per day.', 'success');
            } else if (resp.status === 401 || resp.status === 403) {
                showToast('Invalid API Key', 'error');
            } else {
                const data = await resp.json().catch(() => ({}));
                showToast(data.message || `Unexpected response (${resp.status})`, 'warning');
            }
        } catch (err) {
            hideLoading();
            showToast(`Connection failed: ${err.message}`, 'error');
        }
    });

    // Export all data
    document.getElementById('btnExportAll')?.addEventListener('click', () => {
        const data = {
            history: getHistory().map(h => ({ ...h, imageBase64: '[omitted]' })),
            encyclopedia: getEncyclopedia(),
            exportDate: new Date().toISOString(),
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `plantvision-full-${new Date().toISOString().slice(0,10)}.json`;
        a.click(); URL.revokeObjectURL(url);
        showToast('All data exported', 'success');
    });

    // Import data
    document.getElementById('btnImportData')?.addEventListener('click', () => {
        document.getElementById('importFileInput')?.click();
    });

    document.getElementById('importFileInput')?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const data = JSON.parse(ev.target.result);
                if (data.history && Array.isArray(data.history)) {
                    const existing = getHistory();
                    saveHistory([...data.history, ...existing].slice(0, 500));
                }
                if (data.encyclopedia && typeof data.encyclopedia === 'object') {
                    saveEncyclopedia({ ...data.encyclopedia, ...getEncyclopedia() });
                }
                updateDashboard();
                updateSettingsInfo();
                showToast('Data imported successfully!', 'success');
            } catch { showToast('Invalid file format', 'error'); }
        };
        reader.readAsText(file);
        e.target.value = '';
    });

    // Reset all
    document.getElementById('btnResetAll')?.addEventListener('click', () => {
        if (confirm('Are you sure you want to reset all data, including history, encyclopedia, and settings? This cannot be undone!')) {
            localStorage.removeItem(STORAGE_KEYS.HISTORY);
            localStorage.removeItem(STORAGE_KEYS.ENCYCLOPEDIA);
            state.settings = { apiKey: '' };
            saveSettings();
            const apiKeyEl = document.getElementById('apiKey');
            if (apiKeyEl) apiKeyEl.value = '';
            updateApiStatusUI();
            updateDashboard();
            updateSettingsInfo();
            showToast('All data reset', 'info');
        }
    });

    updateSettingsInfo();
}

function updateSettingsInfo() {
    const history = getHistory();
    const encyclopedia = getEncyclopedia();
    const totalSize = new Blob([
        localStorage.getItem(STORAGE_KEYS.HISTORY) || '',
        localStorage.getItem(STORAGE_KEYS.ENCYCLOPEDIA) || '',
        localStorage.getItem(STORAGE_KEYS.SETTINGS) || '',
    ]).size;

    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setText('setHistoryCount', history.length);
    setText('setEncyclopediaCount', Object.keys(encyclopedia).length);
    setText('setStorageSize', (totalSize / 1024).toFixed(1) + ' KB');
}

// ═══════════════════════════════════════════════════════════
//  MODALS
// ═══════════════════════════════════════════════════════════
function initModals() {
    $$('.modal-close').forEach(btn => {
        btn.addEventListener('click', () => btn.closest('.modal')?.classList.remove('active'));
    });
    $$('.modal-backdrop').forEach(backdrop => {
        backdrop.addEventListener('click', () => backdrop.parentElement?.classList.remove('active'));
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') $$('.modal.active').forEach(m => m.classList.remove('active'));
    });
}

function showLightbox(url) {
    const modal = document.getElementById('lightboxModal');
    const img = document.getElementById('lightboxImage');
    if (modal && img) { img.src = url; modal.classList.add('active'); }
}

function showLoading(text = 'Loading...') {
    const overlay = document.getElementById('loadingOverlay');
    const textEl = document.getElementById('loadingText');
    if (overlay) overlay.classList.add('active');
    if (textEl) textEl.textContent = text;
}

function hideLoading() {
    document.getElementById('loadingOverlay')?.classList.remove('active');
}

// ═══════════════════════════════════════════════════════════
//  TOAST NOTIFICATIONS
// ═══════════════════════════════════════════════════════════
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', warning: 'fa-exclamation-triangle', info: 'fa-info-circle' };
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<i class="fas ${icons[type]}"></i> ${message}`;
    container.appendChild(toast);

    setTimeout(() => { if (toast.parentElement) toast.remove(); }, 3500);
}

// ═══════════════════════════════════════════════════════════
//  GLOBAL SEARCH
// ═══════════════════════════════════════════════════════════
function initSearch() {
    const searchInput = document.getElementById('globalSearch');
    if (!searchInput) return;

    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const term = searchInput.value.trim().toLowerCase();
            if (!term) return;

            const history = getHistory();
            const found = history.find(h =>
                h.topMatch.toLowerCase().includes(term) ||
                h.results.some(r => r.name.toLowerCase().includes(term))
            );

            if (found) {
                navigateTo('history');
                const hs = document.getElementById('historySearch');
                if (hs) { hs.value = term; renderHistory(); }
            } else {
                navigateTo('encyclopedia');
                const es = document.getElementById('encyclopediaSearch');
                if (es) { es.value = term; renderEncyclopedia(); }
            }
        }
    });
}

// ═══════════════════════════════════════════════════════════
//  SIDEBAR TOGGLE (Mobile)
// ═══════════════════════════════════════════════════════════
function initSidebarToggle() {
    document.getElementById('menuToggle')?.addEventListener('click', () => {
        document.getElementById('sidebar')?.classList.toggle('mobile-open');
    });

    document.addEventListener('click', (e) => {
        const sidebar = document.getElementById('sidebar');
        const toggle = document.getElementById('menuToggle');
        if (window.innerWidth <= 768 && sidebar?.classList.contains('mobile-open') &&
            !sidebar.contains(e.target) && !toggle?.contains(e.target)) {
            sidebar.classList.remove('mobile-open');
        }
    });
}

// ═══════════════════════════════════════════════════════════
//  UTILITIES
// ═══════════════════════════════════════════════════════════
function debounce(fn, delay) {
    let timer;
    return function (...args) { clearTimeout(timer); timer = setTimeout(() => fn.apply(this, args), delay); };
}

// ─── Startup message ─────────────────────────────────────
console.log('%c🌿 PlantVision Pro %cReady',
    'font-family: "Nunito", sans-serif; font-weight: 800; font-size: 16px; color: #0B6E4F;',
    'font-weight: 500; color: #5A6B64;');
console.log('   🆓 PlantNet API · Local proxy, no exposure needed');
console.log('   📊 9 Visualization Charts · 🏷️ Tens of thousands of plant species');
console.log('💡 Configure your PlantNet API Key in Settings to get started');
