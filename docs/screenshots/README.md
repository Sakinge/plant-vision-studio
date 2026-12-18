# Screenshots Guide

Screenshots included in this repository:

| File | Description | Status |
|---|---|---|
| `01-dashboard.png` | Dashboard: stat cards + recent recognitions + recognition trend | ✅ Included |
| `02-recognize.png` | Smart Recognition: engine selector + recognition results + confidence/score chart | ✅ Included |
| `03-settings.png` | Settings: API Key configuration (**masked**) + data management + instructions | ✅ Included |
| `04-detect.png` | Local YOLOv8 detection page (original / annotated comparison + result list) | ⬜ Pending |

How to add `04-detect.png`:

1. Install the local engine: `pip install ultralytics`, then restart the server;
2. Open http://127.0.0.1:5000/detect and upload a photo containing a potted plant / plants;
3. Use a window width >= 1400px, capture the full page, and save it in this directory with the filename above.

Notes:

- **Make sure no plaintext API Key is visible in the input box before taking a screenshot** (`03-settings.png` in this directory was masked before committing);
- You can use `Win + Shift + S` or Edge's Web Capture tool;
- After adding a new screenshot, update the corresponding image link at the top of `README.md`.
