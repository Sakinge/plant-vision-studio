/**
 * Plant Detection — Frontend Interaction Logic
 */

// ============ DOM Elements ============
const uploadZone   = document.getElementById("upload-zone");
const fileInput    = document.getElementById("file-input");
const loadingOverlay = document.getElementById("loading-overlay");
const previewContainer = document.getElementById("preview-container");
const originalImg  = document.getElementById("original-img");
const detectedImg  = document.getElementById("detected-img");
const detectionList = document.getElementById("detection-list");
const emptyState   = document.getElementById("empty-state");
const noDetectState = document.getElementById("no-detection-state");
const resultCount  = document.getElementById("result-count");
const modelSelect  = document.getElementById("model-select");
const confSlider   = document.getElementById("conf-slider");
const confValue    = document.getElementById("conf-value");

// ============ State ============
let currentFile = null;

// ============ Init ============
document.addEventListener("DOMContentLoaded", () => {
    loadModels();
    setupUploadEvents();
    setupPasteEvent();
    setupControls();
});

// ============ Model Loading ============
async function loadModels() {
    try {
        const res = await fetch("/api/models");
        const data = await res.json();
        modelSelect.innerHTML = data.models
            .map(m => `<option value="${m.path}">${m.label}</option>`)
            .join("");
        if (data.default) {
            modelSelect.value = data.default;
        }
    } catch (err) {
        modelSelect.innerHTML = '<option value="yolov8n.pt">yolov8n (Pretrained)</option>';
    }
}

// ============ Upload Events ============
function setupUploadEvents() {
    // Click to select
    uploadZone.addEventListener("click", (e) => {
        if (e.target !== fileInput) fileInput.click();
    });

    fileInput.addEventListener("change", (e) => {
        if (e.target.files.length > 0) {
            handleFile(e.target.files[0]);
        }
    });

    // Drag & drop
    uploadZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        uploadZone.classList.add("drag-over");
    });

    uploadZone.addEventListener("dragleave", () => {
        uploadZone.classList.remove("drag-over");
    });

    uploadZone.addEventListener("drop", (e) => {
        e.preventDefault();
        uploadZone.classList.remove("drag-over");
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith("image/")) {
            handleFile(file);
        } else {
            showToast("Please upload an image file", "error");
        }
    });
}

// ============ Paste Event ============
function setupPasteEvent() {
    document.addEventListener("paste", (e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of items) {
            if (item.type.startsWith("image/")) {
                e.preventDefault();
                const file = item.getAsFile();
                handleFile(file);
                return;
            }
        }
    });
}

// ============ Controls ============
function setupControls() {
    confSlider.addEventListener("input", () => {
        const val = parseInt(confSlider.value) / 100;
        confValue.textContent = val.toFixed(2);
    });

    // Re-run detection when confidence changes
    confSlider.addEventListener("change", () => {
        if (currentFile) {
            runDetection(currentFile);
        }
    });
}

// ============ File Handling ============
function handleFile(file) {
    if (!file.type.startsWith("image/")) {
        showToast("Please upload an image file.", "error");
        return;
    }
    currentFile = file;

    // Show original preview
    const reader = new FileReader();
    reader.onload = (e) => {
        originalImg.src = e.target.result;
        previewContainer.classList.remove("hidden");
        uploadZone.style.display = "none";
    };
    reader.readAsDataURL(file);

    // Run detection
    runDetection(file);
}

// ============ API Call ============
async function runDetection(file) {
    // Show loading
    loadingOverlay.classList.remove("hidden");
    detectionList.classList.add("hidden");
    emptyState.classList.add("hidden");
    noDetectState.classList.add("hidden");
    resultCount.textContent = "";

    const formData = new FormData();
    formData.append("image", file);
    formData.append("model", modelSelect.value);
    formData.append("conf", confValue.textContent);

    try {
        const startTime = performance.now();
        const res = await fetch("/api/detect", {
            method: "POST",
            body: formData,
        });
        const elapsed = ((performance.now() - startTime) / 1000).toFixed(1);

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || "Request failed");
        }

        const data = await res.json();
        loadingOverlay.classList.add("hidden");

        if (!data.success) {
            showToast(data.error || "Detection failed", "error");
            return;
        }

        // Show detected image
        detectedImg.src = data.image_base64;
        previewContainer.classList.remove("hidden");

        // Render results
        renderResults(data);
        resultCount.textContent = `(${data.count} object(s), ${elapsed}s)`;

    } catch (err) {
        loadingOverlay.classList.add("hidden");
        showToast(err.message || "Network error", "error");
        console.error(err);
    }
}

// ============ Render Results ============
function renderResults(data) {
    if (data.count === 0) {
        detectionList.classList.add("hidden");
        noDetectState.classList.remove("hidden");
        return;
    }

    noDetectState.classList.add("hidden");
    detectionList.innerHTML = "";
    detectionList.classList.remove("hidden");

    data.detections.forEach((d, i) => {
        const li = document.createElement("li");
        li.className = "detection-item";

        const pct = Math.round(d.confidence * 100);
        let badgeClass = "confidence-high";
        if (pct < 60) badgeClass = "confidence-low";
        else if (pct < 80) badgeClass = "confidence-medium";

        li.innerHTML = `
            <div class="detection-rank">${i + 1}</div>
            <div class="detection-info">
                <div class="detection-name">${escapeHtml(d.class)}</div>
                <div class="detection-meta">
                    Box: (${d.bbox[0].toFixed(0)}, ${d.bbox[1].toFixed(0)}) -> (${d.bbox[2].toFixed(0)}, ${d.bbox[3].toFixed(0)})
                </div>
            </div>
            <div class="detection-confidence">
                <span class="confidence-badge ${badgeClass}">${pct}%</span>
            </div>
        `;
        detectionList.appendChild(li);
    });
}

// ============ Utilities ============
function showToast(message, type = "info") {
    const existing = document.querySelector(".toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => toast.remove(), 3000);
}

function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
}

// Reset upload zone on double-click preview
previewContainer.addEventListener("dblclick", () => {
    uploadZone.style.display = "";
    previewContainer.classList.add("hidden");
    detectionList.classList.add("hidden");
    emptyState.classList.remove("hidden");
    noDetectState.classList.add("hidden");
    resultCount.textContent = "";
    currentFile = null;
    fileInput.value = "";
});
