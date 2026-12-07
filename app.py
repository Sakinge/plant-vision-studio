"""
PlantVision Studio · 植物识别工作台
====================================

一个 Flask 服务，两个识别引擎：

  1. 云端物种识别  —— 前端调用 /api/plantnet/*，后端转发 PlantNet API（需要用户自己的 Key）
  2. 本地目标检测  —— YOLOv8 加载 runs/**/best.pt 或官方预训练权重，纯本地推理

页面：
  /         PlantVision 工作台（控制面板 / 智能识别 / 识别历史 / 数据分析 / 植物百科 / 设置）
  /detect   本地目标检测（YOLOv8）

启动：
  pip install -r requirements.txt
  python app.py
  浏览器打开 http://127.0.0.1:5000

说明：
  - 仓库内 runs/detect/plant_quick_train/weights/best.pt 是一次 5 轮 coco128 冒烟测试的权重，
    用于证明「训练 → 权重 → Web 推理」链路可跑通，**不是植物检测模型**。
  - PlantNet 的 Key 由用户在前端「设置」页填写，存在浏览器 localStorage，不写进本仓库。
"""

import base64
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import requests
from flask import Flask, jsonify, request, send_from_directory

# Windows 中文控制台默认是 GBK，打印 emoji 会抛 UnicodeEncodeError，这里兜底
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

try:
    from ultralytics import YOLO
except ImportError:  # 没装 ultralytics 时仍可启动，只是 /detect 相关接口不可用
    YOLO = None

# ============================================================
#  配置
# ============================================================
PROJECT_ROOT = Path(__file__).resolve().parent
WEB_DIR = PROJECT_ROOT / "web"
RUNS_DIR = PROJECT_ROOT / "runs"

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tiff"}

PRETRAINED_MODELS = {
    "yolov8n.pt", "yolov8s.pt", "yolov8m.pt", "yolov8l.pt", "yolov8x.pt",
    "yolov5nu.pt", "yolov5su.pt", "yolov5mu.pt", "yolov5lu.pt",
}

PLANTNET_BASE = "https://my-api.plantnet.org/v2"

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB


# ============================================================
#  静态页面（前端是普通的 HTML/CSS/JS，不走 Jinja）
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
#  引擎一：本地 YOLOv8 目标检测
# ============================================================
model_cache: dict[str, YOLO] = {}


def get_default_model() -> str:
    """默认模型：优先用 runs 下最新的 best.pt（返回相对路径，供前端下拉框匹配）"""
    if RUNS_DIR.exists():
        found = sorted(RUNS_DIR.rglob("best.pt"), key=lambda p: p.stat().st_mtime, reverse=True)
        if found:
            return found[0].relative_to(PROJECT_ROOT).as_posix()
    return "yolov8n.pt"


def resolve_model_path(model_path: str) -> str:
    """把前端传来的相对路径解析成真实文件路径；官方权重名原样返回"""
    if model_path in PRETRAINED_MODELS:
        return model_path
    p = Path(model_path)
    return str(p if p.is_absolute() else PROJECT_ROOT / p)


def load_model(model_path: str) -> "YOLO":
    if YOLO is None:
        raise RuntimeError("未安装 ultralytics，本地检测不可用：pip install ultralytics")
    if model_path not in model_cache:
        resolved = resolve_model_path(model_path)
        print(f"[模型] 加载: {resolved}")
        if not Path(resolved).exists() and model_path not in PRETRAINED_MODELS:
            raise FileNotFoundError(f"模型文件不存在: {model_path}")
        model_cache[model_path] = YOLO(resolved)
    return model_cache[model_path]


def scan_models() -> list[dict]:
    models = [
        {"path": "yolov8n.pt", "label": "YOLOv8 Nano（预训练，最快）"},
        {"path": "yolov8s.pt", "label": "YOLOv8 Small（预训练）"},
        {"path": "yolov8m.pt", "label": "YOLOv8 Medium（预训练）"},
    ]
    if RUNS_DIR.exists():
        for pt in sorted(RUNS_DIR.rglob("best.pt"), key=lambda p: p.stat().st_mtime, reverse=True):
            exp = pt.parent.parent.name
            models.append({
                "path": pt.relative_to(PROJECT_ROOT).as_posix(),
                "label": f"[训练] {exp}",
            })
    return models


def run_inference(image_bytes: bytes, model_path: str, conf: float) -> dict:
    """返回 {image_base64, detections, count, inference_time}"""
    nparr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("无法解码图片")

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


@app.get("/api/models")
def api_models():
    return jsonify({"models": scan_models(), "default": get_default_model()})


@app.get("/api/health")
def api_health():
    """前端启动时探测本地服务是否可达（直接双击 index.html 时会失败）"""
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
        return jsonify({"success": False, "error": "未上传图片"}), 400

    file = request.files["image"]
    if not file.filename:
        return jsonify({"success": False, "error": "文件名为空"}), 400

    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        return jsonify({
            "success": False,
            "error": f"不支持的格式 {ext}",
        }), 400

    image_bytes = file.read()
    if not image_bytes:
        return jsonify({"success": False, "error": "文件为空"}), 400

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
        print(f"[检测] 错误: {e}", file=sys.stderr)
        return jsonify({"success": False, "error": str(e)}), 500


# ============================================================
#  引擎二：PlantNet 云端物种识别（代理，解决浏览器跨域）
# ============================================================
def _plantnet_forward(payload: dict, endpoint: str) -> tuple[dict, int]:
    """把请求转发给 PlantNet，返回 (响应 JSON, HTTP 状态码)"""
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

    mime, ext = "image/jpeg", "jpg"
    for marker, m, e in (
        ("data:image/png", "image/png", "png"),
        ("data:image/gif", "image/gif", "gif"),
        ("data:image/webp", "image/webp", "webp"),
        ("data:image/bmp", "image/bmp", "bmp"),
    ):
        if marker in image_b64:
            mime, ext = m, e
            break

    if "base64," in image_b64:
        image_b64 = image_b64.split("base64,", 1)[1]
    try:
        img_bytes = base64.b64decode(image_b64)
    except Exception:
        return {"error": "Invalid base64 image"}, 400

    print(f"[PlantNet] identify: {len(img_bytes)} bytes, type={mime}, organ={organ}")
    resp = requests.post(
        f"{PLANTNET_BASE}/identify/all",
        params={"api-key": api_key, "lang": lang},
        files={"images": (f"plant.{ext}", img_bytes, mime)},
        data={"organs": organ},
        timeout=60,
    )
    print(f"[PlantNet] identify <- HTTP {resp.status_code}")
    if resp.ok:
        try:
            return resp.json(), resp.status_code
        except ValueError:
            return {"error": "PlantNet 返回了非 JSON 内容"}, 502
    return {"error": resp.text}, resp.status_code


@app.post("/api/plantnet/test")
def api_plantnet_test():
    payload = request.get_json(silent=True) or {}
    try:
        body, status = _plantnet_forward(payload, "test")
        return jsonify(body), status
    except requests.RequestException as e:
        print(f"[PlantNet] test 失败: {e}", file=sys.stderr)
        return jsonify({"error": str(e)}), 502


@app.post("/api/plantnet/identify")
def api_plantnet_identify():
    payload = request.get_json(silent=True) or {}
    try:
        body, status = _plantnet_forward(payload, "identify")
        return jsonify(body), status
    except requests.RequestException as e:
        print(f"[PlantNet] identify 失败: {e}", file=sys.stderr)
        return jsonify({"error": str(e)}), 502


# ============================================================
#  启动
# ============================================================
if __name__ == "__main__":
    print("=" * 56)
    print("  PlantVision Studio | 植物识别工作台")
    print("=" * 56)
    print("  工作台（云端识别）: http://127.0.0.1:5000/")
    print("  本地检测（YOLOv8）: http://127.0.0.1:5000/detect")
    print(f"  默认检测模型      : {get_default_model()}")
    print("=" * 56)
    app.run(host="0.0.0.0", port=5000, debug=False)
