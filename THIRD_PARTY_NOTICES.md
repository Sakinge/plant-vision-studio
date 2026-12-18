# Third-Party Components and Licenses

The **MIT License in this repository covers only the code and documentation written by the author**. The following third-party components are governed by their respective licenses; please comply with them when using this project.

| Component | Purpose | License | Notes |
|---|---|---|---|
| [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) | Local object detection model & training framework | **AGPL-3.0** | `app.py` imports its Python package; `best.pt` under `runs/` was trained with it. If you redistribute this repository, you must also comply with AGPL-3.0. |
| [PlantNet API](https://plantnet.org) | Cloud plant species recognition | Third-party Terms of Service | Not distributed with this repository; requires your own API Key and compliance with its free quota and usage policies. |
| [Chart.js](https://www.chartjs.org) | Frontend charts | MIT | Loaded via jsDelivr CDN; not bundled in the repository. |
| [Font Awesome](https://fontawesome.com) | Icons | CC BY 4.0 (Icons) / SIL OFL 1.1 (Fonts) | Loaded via cdnjs CDN. |
| Google Fonts | Fonts | Respective font licenses | Loaded via CDN. |
| `runs/detect/plant_quick_train/` | Artifacts from a `coco128` smoke-test training run | Same as YOLOv8 (AGPL-3.0) | Provided only to demonstrate the end-to-end "training -> weights -> web inference" pipeline; **not a plant detection model**. |

If you only use the parts written by the author (Flask routes, frontend pages, scripts), you may use them under the MIT License;
once distributed together with YOLOv8, the combined work is subject to AGPL-3.0.
