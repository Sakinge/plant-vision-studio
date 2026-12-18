"""
PlantVision Studio · Plant Recognition Workbench
====================================

One Flask server, two recognition engines:

  1. Cloud Species Recognition  — Frontend calls /api/plantnet/*, backend proxies PlantNet API (requires user's own Key)
  2. Local Object Detection     — YOLOv8 loads runs/**/best.pt or official pretrained weights, pure local inference

Pages:
  /         PlantVision Workbench (Dashboard / Smart Recognition / History / Analytics / Encyclopedia / Settings)
  /detect   Local Object Detection (YOLOv8)

Start:
  pip install -r requirements.txt
  python app.py
  Open http://127.0.0.1:5000 in your browser

Notes:
  - runs/detect/plant_quick_train/weights/best.pt is a 5-epoch coco128 smoke-test weight
    to prove the "training -> weights -> web inference" pipeline works; **it is not a plant detection model**.
  - PlantNet API Key is entered by the user on the frontend Settings page, stored in browser localStorage, and never written to this repo.
"""

import base64
import io
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import requests
from flask import Flask, jsonify, request, send_from_directory
from PIL import Image, ImageOps

# On Windows consoles with legacy encoding, replace unencodable characters instead of crashing
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(errors="replace")
    except Exception:
        pass

try:
    from ultralytics import YOLO
except ImportError:  # Still starts without ultralytics; /detect endpoints will be unavailable
    YOLO = None

# ============================================================
#  Configuration
# ============================================================
PROJECT_ROOT = Path(__file__).resolve().parent
WEB_DIR = PROJECT_ROOT / "web"
RUNS_DIR = PROJECT_ROOT / "runs"

# Supported upload image formats (server converts all to JPEG; see normalize_image)
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}

# Downscale proportionally if longest side exceeds this value to avoid slow inference / PlantNet limits
MAX_IMAGE_SIDE = 2000
JPEG_QUALITY = 88

PRETRAINED_MODELS = {
    "yolov8n.pt", "yolov8s.pt", "yolov8m.pt", "yolov8l.pt", "yolov8x.pt",
    "yolov5nu.pt", "yolov5su.pt", "yolov5mu.pt", "yolov5lu.pt",
}

PLANTNET_BASE = "https://my-api.plantnet.org/v2"

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB


# ============================================================
#  Static Pages (plain HTML/CSS/JS, no Jinja templates)
# ============================================================
@app.get("/")
def page_index():
    return send_from_directory(WEB_DIR, "index.html")


@app.get("/detect")
def page_detect():
    return send_from_directory(WEB_DIR, "detect.html")


@app.get("/<path:filename>")
def web_asset(filename):
    if (WEB_DIR / filename).is_file():
        return send_from_directory(WEB_DIR, filename)
    return jsonify({"success": False, "error": "not found"}), 404


# ============================================================
#  Engine 1: Local YOLOv8 Object Detection
# ============================================================
model_cache: dict[str, YOLO] = {}


DEFAULT_MODEL = "yolov8n.pt"


def get_default_model() -> str:
    """Default to official pretrained yolov8n.

    COCO's 80 classes include 'potted plant', which can detect potted plants;
    we do not auto-pick weights from runs/ to avoid mistaking smoke-test weights for a plant model.
    """
    return DEFAULT_MODEL


def resolve_model_path(model_path: str) -> str:
    """Resolve a frontend relative path to a real file path; return official weight names as-is"""
    if model_path in PRETRAINED_MODELS:
        return model_path
    p = Path(model_path)
    return str(p if p.is_absolute() else PROJECT_ROOT / p)


def load_model(model_path: str) -> "YOLO":
    if YOLO is None:
        raise RuntimeError("ultralytics is not installed; local detection is unavailable: pip install ultralytics")
    if model_path not in model_cache:
        resolved = resolve_model_path(model_path)
        print(f"[Model] Loading: {resolved}")
        if not Path(resolved).exists() and model_path not in PRETRAINED_MODELS:
            raise FileNotFoundError(f"Model file not found: {model_path}")
        model_cache[model_path] = YOLO(resolved)
    return model_cache[model_path]


def scan_models() -> list[dict]:
    models = [
        {"path": "yolov8n.pt", "label": "YOLOv8 Nano (Pretrained, Fastest)"},
        {"path": "yolov8s.pt", "label": "YOLOv8 Small (Pretrained)"},
        {"path": "yolov8m.pt", "label": "YOLOv8 Medium (Pretrained)"},
    ]
    if RUNS_DIR.exists():
        for pt in sorted(RUNS_DIR.rglob("*.pt"), key=lambda p: p.stat().st_mtime, reverse=True):
            rel = pt.relative_to(PROJECT_ROOT).as_posix()
            exp = pt.parent.parent.name
            # Clearly label filenames containing coco128 / smoke as non-plant models
            if "coco128" in rel.lower() or "smoke" in rel.lower():
                label = f"[Smoke Test · Non-Plant Model] {exp}"
            else:
                label = f"[Trained Weights] {exp}"
            models.append({"path": rel, "label": label})
    return models


def run_inference(image_bytes: bytes, model_path: str, conf: float) -> dict:
    """Return {image_base64, detections, count, inference_time}"""
    nparr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Unable to decode image")

    model = load_model(model_path)
    t0 = time.time()
    results = model(img, conf=conf, verbose=False)[0]
    inference_time = round(time.time() - t0, 3)

    annotated = results.plot()
    ok, buffer = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 85])
    img_base64 = "data:image/jpeg;base64," + base64.b64encode(buffer).decode("utf-8")

    detections = []
    boxes = results.boxes
    if boxes is not None and len(boxes) > 0:
        for box in boxes:
            cls_id = int(box.cls[0])
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            detections.append({
                "class": results.names[cls_id] if results.names else str(cls_id),
                "confidence": round(float(box.conf[0]), 4),
                "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
            })
        detections.sort(key=lambda d: d["confidence"], reverse=True)

    return {
        "image_base64": img_base64,
        "detections": detections,
        "count": len(detections),
        "inference_time": inference_time,
    }


def normalize_image(image_bytes: bytes) -> bytes:
    """Convert any common image format to JPEG bytes.

    - Supports JPG / PNG / WEBP / BMP / TIFF (and other formats Pillow can read)
    - Auto-orients mobile photos based on EXIF
    - Composites alpha channel onto white background (JPEG does not support alpha)
    - Downscales proportionally when longest side exceeds MAX_IMAGE_SIDE
    """
    try:
        im = Image.open(io.BytesIO(image_bytes))
        im.load()
    except Exception as exc:
        raise ValueError(f"Unable to parse image; supported formats: JPG / PNG / WEBP / BMP / TIFF: {exc}") from exc

    im = ImageOps.exif_transpose(im)

    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        background = Image.new("RGB", im.size, (255, 255, 255))
        background.paste(im, mask=im.split()[-1])
        im = background
    elif im.mode != "RGB":
        im = im.convert("RGB")

    if max(im.size) > MAX_IMAGE_SIDE:
        im.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE), Image.LANCZOS)

    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=JPEG_QUALITY, optimize=True)
    return buf.getvalue()


@app.get("/api/models")
def api_models():
    return jsonify({"models": scan_models(), "default": get_default_model()})


@app.get("/api/health")
def api_health():
    """Probed by frontend on startup to check if local server is reachable (fails if opening index.html via file://)"""
    return jsonify({
        "ok": True,
        "engines": {
            "local_yolo": YOLO is not None,
            "plantnet_proxy": True,
        },
    })


@app.post("/api/detect")
def api_detect():
    if "image" not in request.files:
        return jsonify({"success": False, "error": "No image uploaded"}), 400

    file = request.files["image"]
    if not file.filename:
        return jsonify({"success": False, "error": "Empty filename"}), 400

    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        return jsonify({
            "success": False,
            "error": f"Unsupported format {ext}; please upload {' / '.join(sorted(ALLOWED_EXTENSIONS))}",
        }), 400

    image_bytes = file.read()
    if not image_bytes:
        return jsonify({"success": False, "error": "Empty file"}), 400

    # Convert to JPEG: cv2 may not support all BMP/TIFF/WEBP variants, Pillow is more reliable
    try:
        image_bytes = normalize_image(image_bytes)
    except ValueError as e:
        return jsonify({"success": False, "error": str(e)}), 400

    model_path = request.form.get("model") or get_default_model()
    try:
        conf = float(request.form.get("conf", 0.25))
    except ValueError:
        conf = 0.25
    conf = max(0.01, min(0.95, conf))

    try:
        result = run_inference(image_bytes, model_path, conf)
        result["success"] = True
        return jsonify(result)
    except FileNotFoundError as e:
        return jsonify({"success": False, "error": str(e)}), 404
    except Exception as e:
        print(f"[Detect] Error: {e}", file=sys.stderr)
        return jsonify({"success": False, "error": str(e)}), 500


# ============================================================
#  Engine 2: PlantNet Cloud Species Recognition (proxy to avoid browser CORS)
# ============================================================
def _plantnet_forward(payload: dict, endpoint: str) -> tuple[dict, int]:
    """Forward request to PlantNet and return (response JSON, HTTP status code)"""
    api_key = (payload.get("apiKey") or "").strip()
    if not api_key:
        return {"error": "Missing apiKey"}, 400

    if endpoint == "test":
        resp = requests.get(f"{PLANTNET_BASE}/projects", params={"api-key": api_key}, timeout=15)
        print(f"[PlantNet] test -> HTTP {resp.status_code}")
        return {"status": resp.status_code}, resp.status_code

    image_b64 = payload.get("image") or ""
    organ = payload.get("organ") or "auto"
    lang = payload.get("lang") or "zh"
    if not image_b64:
        return {"error": "Missing image"}, 400

    if "base64," in image_b64:
        image_b64 = image_b64.split("base64,", 1)[1]
    try:
        img_bytes = base64.b64decode(image_b64)
    except Exception:
        return {"error": "Invalid base64 image"}, 400

    # PlantNet only reliably supports JPEG/PNG; convert to JPEG here (and downscale large images)
    try:
        img_bytes = normalize_image(img_bytes)
    except ValueError as e:
        return {"error": str(e)}, 400

    print(f"[PlantNet] identify: {len(img_bytes)} bytes (converted to JPEG), organ={organ}")
    resp = requests.post(
        f"{PLANTNET_BASE}/identify/all",
        params={"api-key": api_key, "lang": lang},
        files={"images": ("plant.jpg", img_bytes, "image/jpeg")},
        data={"organs": organ},
        timeout=60,
    )
    print(f"[PlantNet] identify <- HTTP {resp.status_code}")
    if resp.ok:
        try:
            return resp.json(), resp.status_code
        except ValueError:
            return {"error": "PlantNet returned non-JSON content"}, 502
    return {"error": resp.text}, resp.status_code


@app.post("/api/plantnet/test")
def api_plantnet_test():
    payload = request.get_json(silent=True) or {}
    try:
        body, status = _plantnet_forward(payload, "test")
        return jsonify(body), status
    except requests.RequestException as e:
        print(f"[PlantNet] test failed: {e}", file=sys.stderr)
        return jsonify({"error": str(e)}), 502


@app.post("/api/plantnet/identify")
def api_plantnet_identify():
    payload = request.get_json(silent=True) or {}
    try:
        body, status = _plantnet_forward(payload, "identify")
        return jsonify(body), status
    except requests.RequestException as e:
        print(f"[PlantNet] identify failed: {e}", file=sys.stderr)
        return jsonify({"error": str(e)}), 502


# ============================================================
#  Startup
# ============================================================
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print("=" * 56)
    print("  PlantVision Studio | Plant Recognition Workbench")
    print("=" * 56)
    print(f"  Workbench (Cloud) : http://127.0.0.1:{port}/")
    print(f"  Local Detection   : http://127.0.0.1:{port}/detect")
    print(f"  Default Model     : {get_default_model()}")
    print("=" * 56)
    app.run(host="0.0.0.0", port=port, debug=False)
