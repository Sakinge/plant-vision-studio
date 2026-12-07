# 截图说明

仓库里的截图：

| 文件 | 内容 | 状态 |
|---|---|---|
| `01-dashboard.png` | 控制面板：统计卡片 + 最近识别 + 识别趋势 | ✅ 已有 |
| `02-recognize.png` | 智能识别：引擎下拉 + 识别结果 + 置信度/匹配度图表 | ✅ 已有 |
| `03-settings.png` | 系统设置：API Key 配置（**已打码**）+ 数据管理 + 使用说明 | ✅ 已有 |
| `04-detect.png` | 本地 YOLOv8 检测页（原图 / 标注图对比 + 结果列表） | ⬜ 待补 |

补充 `04-detect.png` 的方法：

1. 装好本地引擎：`pip install ultralytics -i https://pypi.tuna.tsinghua.edu.cn/simple`，重启服务；
2. 打开 http://127.0.0.1:5000/detect ，上传一张含盆栽/植物的照片；
3. 窗口宽度 ≥ 1400px，截整个页面，按上表命名放进本目录。

注意：

- **截图前务必确认 API Key 输入框里没有明文**（本目录的 `03-settings.png` 是打码后放上来的）；
- 建议用 `Win + Shift + S` 区域截图，或用 Edge 的「网页捕获」；
- 新增截图后，把 README 顶部对应位置替换成新图片即可。
