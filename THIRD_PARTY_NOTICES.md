# 第三方组件与许可说明

本仓库的 **MIT 许可只覆盖由作者编写的代码与文档**。以下第三方内容遵循其各自的许可证，使用时请一并遵守。

| 组件 | 用途 | 许可证 | 说明 |
|---|---|---|---|
| [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) | 本地目标检测的模型与训练框架 | **AGPL-3.0** | `app.py` 导入其 Python 包；`runs/` 下的 `best.pt` 由它训练产生。若对外分发本仓库，需同时满足 AGPL-3.0 的要求。 |
| [PlantNet API](https://plantnet.org) | 云端植物物种识别 | 第三方服务条款 | 不随仓库分发；调用需自行申请 API Key，遵守其免费额度与使用政策。 |
| [Chart.js](https://www.chartjs.org) | 前端图表 | MIT | 通过 jsDelivr CDN 引入，未打包进仓库。 |
| [Font Awesome](https://fontawesome.com) | 图标 | CC BY 4.0（图标） / SIL OFL 1.1（字体） | 通过 cdnjs CDN 引入。 |
| Google Fonts | 字体 | 各自字体许可 | 通过 CDN 引入。 |
| `runs/detect/plant_quick_train/` | 一次 coco128 冒烟测试的训练产物 | 同 YOLOv8（AGPL-3.0） | 仅用于证明「训练 → 权重 → Web 推理」链路可跑通，**不是植物检测模型**。 |

如果你只想使用本仓库中作者编写的部分（Flask 路由、前端页面、脚本），可以按 MIT 使用；
一旦连同 YOLOv8 一起分发，整体就需要遵守 AGPL-3.0。
