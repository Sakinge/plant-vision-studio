# PlantVision Studio · Plant Recognition Workbench

> One Flask server, two recognition engines: **Cloud Species Recognition** (PlantNet API) + **Local Object Detection** (YOLOv8).
> The frontend is a 5-page Single Page Application with 10+ Chart.js charts, recognition history, and analytics.

> 🌐 **Live Demo**: **<https://plant.sakinge.com>** (Cloud Recognition Edition · HTTPS)

![Dashboard](docs/screenshots/01-dashboard.png)

| Smart Recognition (Switchable Engine) | Settings |
|---|---|
| ![](docs/screenshots/02-recognize.png) | ![](docs/screenshots/03-settings.png) |

> The second screenshot is from the **full local edition**: the red notice shows the graceful degradation when `ultralytics` is not installed (the local engine option is disabled with an install command).
> The live online edition uses cloud-only mode and does not display this dropdown.

---

## Live Deployment

Deployed publicly for immediate hands-on preview:

| Item | Details |
|---|---|
| URL | **<https://plant.sakinge.com>** |
| Domain / SSL | Custom domain + Let's Encrypt free certificate (TLS 1.3, auto-renewal) |
| Server | Ubuntu + **Nginx reverse proxy** -> Flask app |
| Online Edition | **Cloud Recognition Edition**: PlantNet species recognition only (no engine switcher on the recognition page) |
| Why local engine is disabled online | Limited server RAM. Local YOLOv8 requires PyTorch (~2.5 GB dependencies + inference memory), which is not installed on the demo server |

> **Live Demo vs. Full Repository**: The live deployment runs the cloud-only edition to showcase the UI and recognition workflow;
> this repository contains the **full dual-engine edition** (cloud / local switching + graceful degradation when `ultralytics` is missing + 15 frontend unit tests).
> Clone and run locally to see the full UI with the "Recognition Engine" dropdown shown in the screenshot above.

Deployment snippet (adjust ports as needed):

```nginx
# Nginx reverse proxy snippet
server {
    listen 443 ssl http2;
    server_name plant.sakinge.com;
    # ssl_certificate ... (managed by certbot)

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Obtain and auto-renew the certificate with `certbot --nginx -d plant.sakinge.com`.

## What It Is

| Engine | What It Does | Requirements | Status |
|---|---|---|---|
| ☁️ **Cloud Species Recognition** | Upload a plant photo -> returns scientific name, confidence, similar images | PlantNet free API (bring your own Key) | Internet + API Key |
| 🔍 **Local Object Detection** | Upload an image -> YOLOv8 bounding boxes, class / confidence / coordinates | Local PyTorch, runs on CPU | Out of the box |

**Switch between both engines on the same recognition page** without leaving:

| Option | Behavior |
|---|---|
| **Auto** (default) | Uses cloud PlantNet if an API Key is configured; otherwise falls back to local detection |
| **Cloud · PlantNet** | Forces cloud species recognition (outputs scientific name / common names / family & genus) |
| **Local · YOLOv8** | Forces local object detection (outputs COCO class + annotated image + inference time) |

The top of the result card shows which engine was used and the elapsed time; local detection also includes the annotated image with bounding boxes.
This ensures **the entire recognition workflow works even without an API Key**.

Both engines share the same server and frontend:

```
Browser
  ├── GET  /            -> PlantVision Workbench (Dashboard / Recognize / History / Analytics / Encyclopedia / Settings)
  ├── GET  /detect      -> Standalone Local Detection Page (YOLOv8, directly accessible)
  │
  ├── POST /api/plantnet/identify  -> Flask proxy -> my-api.plantnet.org
  ├── POST /api/plantnet/test      -> Validate API Key
  ├── POST /api/detect             -> Local YOLOv8 inference
  └── GET  /api/models             -> List available models
```

All frontend requests use **same-origin relative paths**, so after merging the standalone proxy (`server.py`, 145 lines) into Flask, zero frontend URLs needed to change.
The recognition layer uses an **adapter**: local detection results are mapped to the same schema as PlantNet (`name / score / commonNames / family / genus`), so both engines share the same rendering, history, and analytics charts.

## Features

**Workbench (`/`)**

- Dashboard: stat cards (total recognitions, average confidence, 7-day trend) + Chart.js charts
- Smart Recognition: upload / camera capture -> calls cloud PlantNet or local YOLOv8 based on selected engine -> result cards
  (cloud returns scientific name / common names / family & genus / GBIF link; local returns class / confidence / annotated image / inference time)
- Recognition History: `localStorage` persistence, search, pagination, JSON import / export
- Analytics: category distribution, confidence distribution, monthly heatmap, and 10+ charts
- Plant Encyclopedia: built-in common plant entries
- Settings: configure / test PlantNet API Key, theme, clear data

**Local Detection (`/detect`)**

- Drag-and-drop / click / `Ctrl+V` paste upload
- Model dropdown (3 official pretrained models + auto-scanned local trained weights)
- Confidence threshold slider (`0.05 ~ 0.95`)
- Side-by-side original vs. annotated image comparison, detection list, inference time

## Quick Start

**Easiest way: double-click `start.bat`** — it checks Python, installs missing dependencies, frees port 5000, starts the server, and opens your browser.

Manual startup:

```bash
# 1. Install dependencies
pip install -r requirements.txt

# 2. Start server (default port 5000)
python app.py

# 3. Open in browser
#    Workbench        http://127.0.0.1:5000/
#    Local Detection  http://127.0.0.1:5000/detect
```

> If port 5000 is occupied, override it via environment variable: `set PORT=5001 && python app.py`
> (`start.bat` defaults to 5000; edit it or run from CLI to use a different port.)

On the first local detection run, `ultralytics` will automatically download `yolov8n.pt` (~6 MB).

### Using Cloud Recognition

1. Register for a free API Key at [plantnet.org](https://plantnet.org);
2. Open the Workbench -> **Settings** in the sidebar -> enter your Key -> click **Test Connection**;
3. Return to **Smart Recognition** and upload a photo.

> Your API Key is stored only in browser `localStorage`, sent to Flask per request, and forwarded to PlantNet via the `api-key` parameter — **it is never written to the repository or saved to server disk**.

## API Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/models` | Returns available models and the default model |
| `POST` | `/api/detect` | `form-data`: `image` (required), `conf` (optional, `0.01~0.95`), `model` (optional); returns base64 annotated image + detections array |
| `POST` | `/api/plantnet/test` | JSON: `{apiKey}`; returns `{status}` |
| `POST` | `/api/plantnet/identify` | JSON: `{apiKey, image(DataURL), organ, lang}`; forwards PlantNet response |

Example `/api/detect` response:

```json
{
  "success": true,
  "image_base64": "data:image/jpeg;base64,...",
  "detections": [
    {"class": "potted plant", "confidence": 0.87, "bbox": [120.0, 88.0, 402.0, 366.0]}
  ],
  "count": 1,
  "inference_time": 0.42
}
```

## Training Your Own Model

```bash
# 1. Download dataset from Roboflow (requires your own API Key via env var)
set ROBOFLOW_API_KEY=your_key
python scripts/download_dataset.py

# 2. Train
python scripts/train.py --data datasets/plants/data.yaml --epochs 50 --imgsz 640

# 3. After training, best.pt is saved under runs/detect/train*/weights/
#    Restart app.py and it will automatically appear in the frontend model dropdown
```

Two additional CLI scripts: `detect_image.py` (batch image detection) and `detect_webcam.py` (real-time webcam detection).

## Testing

The frontend recognition logic has a reproducible unit test suite (**no browser or external dependencies required**):

```bash
node tests/test_engine.js
```

It loads the real `web/js/app.js` using Node's `vm` module with minimal stubs for `document` / `localStorage` / `fetch`, verifying:

1. **Engine selection**: all combinations of Auto / Cloud / Local × Key present/missing × Local available/unavailable;
2. **Result adapter**: whether local YOLOv8 `{class, confidence, bbox}` maps to the same schema as PlantNet;
3. **Empty result fallback**: returns "Unrecognized" when no objects are detected.

Expected output:

```
Result: 15 passed / 0 failed
```

> This tests the actual `app.js` that runs in production, not a duplicated copy.

## Directory Structure

```
plant-vision-studio/
├── app.py                     # Flask: static pages + local detection API + PlantNet proxy
├── web/                       # Frontend (plain HTML/CSS/JS, no template engine)
│   ├── index.html             # Workbench (5 page sections)
│   ├── detect.html            # Local detection page
│   ├── css/style.css          # Workbench styles
│   ├── css/detect.css         # Detection page styles
│   ├── js/app.js              # Workbench logic (navigation, recognition, charts, history)
│   └── js/detect.js           # Detection page logic
├── scripts/                   # Training / dataset download / CLI detection
├── tests/test_engine.js       # Frontend recognition unit tests (run with node)
├── runs/detect/plant_quick_train/   # Smoke-test training artifacts (curves + coco128_smoke_test.pt)
├── docs/screenshots/          # UI screenshots
└── requirements.txt
```

## Supported Image Formats

| Item | Details |
|---|---|
| **Supported Formats** | `JPG` / `JPEG` / `PNG` / `WEBP` / `BMP` / `TIFF` |
| **Max File Size** | 16 MB (server `MAX_CONTENT_LENGTH`) |
| **Resizing** | Automatically downscaled proportionally if the longest side exceeds 2000 px |
| **Unified Transcoding** | Server converts images to JPEG via Pillow before inference / PlantNet upload, so BMP and TIFF work seamlessly |

Both engines share the same format pipeline:

- **Local Detection**: decodes with `cv2.imdecode` first, falling back to Pillow if needed;
- **Cloud Recognition**: converts to JPEG before forwarding to PlantNet (PlantNet only reliably supports JPEG / PNG).

Other formats (such as GIF or HEIC) return `400` with a list of supported extensions.

## ⚠️ Honest Notes (Important)

**1. The included weights are "smoke-test weights", not a plant detection model**

`runs/detect/plant_quick_train/weights/coco128_smoke_test.pt` was trained from `yolov8n.pt` on **coco128** for **5 epochs** (`imgsz=320`, CPU, `batch=8`) solely to verify the "training -> weights -> web inference" pipeline.
`datasets/` is not included in the repository, and **no dedicated plant detection model was trained**, so this repository does not claim any "plant detection accuracy / mAP" metrics.

To avoid any confusion:

1. Renamed `best.pt` to **`coco128_smoke_test.pt`**;
2. Changed the **default model to official `yolov8n.pt`** (COCO 80 classes include `potted plant`, which can detect potted plants);
3. Labeled this weight in the frontend dropdown as **`[Smoke Test · Non-Plant Model]`**.

To see plant bounding boxes in action:
- Use the official pretrained `yolov8n.pt` (already the default) and upload a photo of a potted plant;
- Or train your own plant model with a Roboflow dataset as described above, and it will appear in the dropdown automatically.

**2. Cloud recognition uses a third-party API, not a custom-trained model**

Species recognition is powered entirely by PlantNet, which has a limited free quota. **Without an API Key, switch the engine to "Local" or use "Auto" to run local YOLOv8 detection** — the app remains functional, though without scientific species names.

**3. Live demo is the cloud-only edition**

To save server memory, the public deployment **enables only cloud PlantNet recognition** without PyTorch / `ultralytics`:

- The live recognition page has no "Recognition Engine" dropdown and no `/detect` local detection page;
- The full repository includes engine switching, local YOLOv8 detection, and graceful degradation notices;
- Both share the same UI structure and data model.

**4. Frontend depends on CDNs**

Chart.js, Font Awesome, and Google Fonts are loaded from CDNs; offline environments will lack styling and charts.

**5. Data is stored in the browser**

Recognition history and settings are stored in `localStorage`; clearing browser cache removes them, as there is no backend database.

## FAQ

**Q: The page loads, but clicking Recognize says "Cannot connect to local server"?**

You probably **double-clicked `index.html`** directly (`file:///...` in the address bar). Browsers block API requests from `file://`.
Run the server instead:

```bash
python app.py          # or double-click start.bat
# Then visit http://127.0.0.1:5000/
```

On startup, the page probes `/api/health` and displays a red banner at the top if it cannot connect.

**Q: I entered a PlantNet Key, but it says "Invalid API Key / Bad token"?**

Use **Settings -> Test Connection** first, which queries PlantNet's `/v2/projects`:

- Returns `401` -> Invalid Key: check on [plantnet.org](https://plantnet.org) that the key is active and has no extra spaces;
- Returns `200` -> Key is valid; recognition failed for another reason (e.g. `429` free quota exceeded).

**Q: It says "ultralytics not installed" / local detection is unavailable?**

The local engine requires extra dependencies (including PyTorch, **~2.5 GB**):

```bash
pip install ultralytics
```

**Restart the server** after installing. When not installed, the app will not crash:

- In the "Recognition Engine" selector, **Local** is grayed out and labeled `ultralytics not installed`;
- When set to **Auto** without a Key and without local detection, it falls back to Cloud and prompts you to configure a Key;
- `start.bat` also checks and prints a notice on startup without blocking launch.

In short: **it works without `ultralytics`** (via cloud PlantNet), and installing it unlocks local detection.

## Credits & Licenses

| Component | Source | License |
|---|---|---|
| Local detection framework | [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) | **AGPL-3.0** |
| Cloud recognition | [PlantNet API](https://plantnet.org) | Third-party Terms of Service |
| Charts / Icons | Chart.js · Font Awesome | MIT · CC BY 4.0 / OFL |
| Flask server, frontend pages, training scripts | This project | MIT (see [LICENSE](LICENSE)) |

> The code in this repository is MIT-licensed, but it depends on and wraps AGPL-3.0 YOLOv8; if you redistribute the whole project, please comply with AGPL-3.0.

## License

[MIT License](LICENSE) — Code and documentation written by the author may be used freely with copyright notice preserved.

For third-party component licenses and boundaries (YOLOv8 AGPL-3.0, PlantNet ToS, Chart.js CDN, etc.), see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
