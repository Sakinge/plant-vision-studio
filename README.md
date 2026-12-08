# PlantVision Studio · 植物识别工作台

> 一个 Flask 服务，两个识别引擎：**云端物种识别**（PlantNet API）+ **本地目标检测**（YOLOv8）。
> 前端是一套 5 页的单页应用，带 10+ 个 Chart.js 图表、识别历史与数据统计。

> 🌐 **在线演示**：**<https://plant.sakinge.com>** （云端识别版 · HTTPS）

![控制面板](docs/screenshots/01-dashboard.png)

| 智能识别（引擎可切换） | 系统设置 |
|---|---|
| ![](docs/screenshots/02-recognize.png) | ![](docs/screenshots/03-settings.png) |

> 第二张截图来自**本地完整版**：红字提示是「没装 ultralytics 时本地引擎自动置灰并给出安装命令」的降级逻辑。
> 线上精简版只走云端，界面上不显示这个下拉。

---

## 线上部署

已经部署到公网，可以直接打开体验：

| 项 | 内容 |
|---|---|
| 地址 | **<https://plant.sakinge.com>** |
| 域名 / 证书 | 自有域名 + Let's Encrypt 免费证书（TLS 1.3，自动续期） |
| 服务器 | Ubuntu + **Nginx 反向代理** → Flask 应用 |
| 线上版本 | **云端识别版**：只启用 PlantNet 物种识别（识别页没有引擎切换下拉） |
| 为什么不启用本地引擎 | 服务器内存有限。本地 YOLOv8 需要 PyTorch（约 2.5 GB 依赖 + 推理时占用内存），线上没有安装 |

> **线上 ≠ 仓库全部功能**：线上部署的是只接云端的精简版，用于展示界面与识别流程；
> 仓库里的代码是后来合并的**双引擎完整版**（云端 / 本地可切换 + 缺 ultralytics 时自动降级 + 15 项前端逻辑测试）。
> 把仓库 clone 到本地跑，就能看到下方截图里那个带「识别引擎」下拉的完整界面。

部署要点（参考配置，端口按服务器实际情况调整）：

```nginx
# Nginx 反向代理片段
server {
    listen 443 ssl http2;
    server_name plant.sakinge.com;
    # ssl_certificate ...（certbot 自动生成）

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

证书用 `certbot --nginx -d plant.sakinge.com` 一条命令申请并自动配置续期。

## 它是什么

| 引擎 | 做什么 | 依赖 | 状态 |
|---|---|---|---|
| ☁️ **云端物种识别** | 上传植物照片 → 返回物种学名、置信度、相似图 | PlantNet 免费 API（需自备 Key） | 需联网 + Key |
| 🔍 **本地目标检测** | 上传图片 → YOLOv8 画框、返回类别/置信度/坐标 | 本地 PyTorch，CPU 可跑 | 开箱即用 |

**两个引擎在同一个识别页里切换**，不用换页面：

| 选项 | 行为 |
|---|---|
| **自动**（默认） | 配了 PlantNet Key 就走云端，没配就自动改用本地检测 |
| **云端 · PlantNet** | 强制走云端物种识别（输出学名 / 俗名 / 科属） |
| **本地 · YOLOv8** | 强制本地目标检测（输出 COCO 类别 + 标注图 + 推理耗时） |

结果卡片顶部会显示本次用的是哪个引擎、耗时多少；本地检测还会附带模型画好框的标注图。
这样**即使没有 API Key，整个识别流程也是能跑通的**。

两个引擎共用同一个服务、同一套前端：

```
浏览器
  ├── GET  /            → PlantVision 工作台（控制面板 / 识别 / 历史 / 分析 / 百科 / 设置）
  ├── GET  /detect      → 本地目标检测独立页（YOLOv8，可直接访问）
  │
  ├── POST /api/plantnet/identify  → Flask 转发 → my-api.plantnet.org
  ├── POST /api/plantnet/test      → 校验 Key 是否可用
  ├── POST /api/detect             → 本地 YOLOv8 推理
  └── GET  /api/models             → 可用模型列表
```

前端的请求全部是**同源相对路径**，所以原来的本地代理服务（`server.py`，145 行）被合并进 Flask 后，前端一行代码都不用改。
识别层做了**适配器**：本地检测结果被映射成和 PlantNet 一样的结构（`name / score / commonNames / family / genus`），因此两套引擎共用同一套渲染、历史记录与统计图表。

## 功能

**工作台（`/`）**

- 控制面板：识别总数、平均置信度、近 7 日趋势等统计卡片 + Chart.js 图表
- 智能识别：上传 / 摄像头拍照 → 按当前引擎调用云端 PlantNet 或本地 YOLOv8 → 结果卡片
  （云端给学名 / 俗名 / 科属 / GBIF 链接，本地给类别 / 置信度 / 标注图 / 推理耗时）
- 识别历史：localStorage 持久化、搜索、分页、导入 / 导出 JSON
- 数据分析：类目分布、置信度分布、月度热力图等 10+ 图表
- 植物百科：内置常见植物条目
- 设置：填写 / 校验 PlantNet API Key、主题、清除数据

**本地检测（`/detect`）**

- 拖拽 / 点击 / `Ctrl+V` 粘贴上传
- 模型下拉切换（3 个官方预训练 + 仓库内训练权重自动扫描）
- 置信度阈值滑块（0.05 ~ 0.95）
- 原图与标注图左右对比、检测结果列表、推理耗时

## 快速开始

**最省事：双击 `start.bat`** —— 它会自动检查 Python、装缺失的依赖、释放 5000 端口、启动服务并打开浏览器。

手动启动：

```bash
# 1. 安装依赖
pip install -r requirements.txt

# 2. 启动（默认 5000 端口）
python app.py

# 3. 打开浏览器
#    工作台    http://127.0.0.1:5000/
#    本地检测  http://127.0.0.1:5000/detect
```

> `start.bat` 内的中文提示按 **GBK（cp936）** 编码保存，并在开头执行了 `chcp 936`，
> 所以双击运行时中文不会乱码；用编辑器打开时如果看到乱码，把编码切成 GBK 即可。

> 5000 端口被占用时，可以用环境变量换端口：`set PORT=5001 && python app.py`
> （`start.bat` 默认仍用 5000，需要换端口请手动改最后一行或直接命令行启动）

首次做本地检测时，ultralytics 会自动下载 `yolov8n.pt`（约 6 MB）。

### 用云端识别

1. 到 [plantnet.org](https://plantnet.org) 免费申请 API Key；
2. 打开工作台 → 左侧「设置」→ 填入 Key → 点「测试连接」；
3. 回到「智能识别」上传照片即可。

> Key 只存在浏览器的 `localStorage` 里，请求时由前端传给 Flask，再由 Flask 带在 `api-key` 参数上转发给 PlantNet —— **不会写进仓库，也不会落到服务端磁盘**。

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/models` | 返回可用模型列表与默认模型 |
| `POST` | `/api/detect` | `form-data`：`image`（必填）、`conf`（可选，0.01~0.95）、`model`（可选）；返回 base64 标注图 + 检测框数组 |
| `POST` | `/api/plantnet/test` | JSON：`{apiKey}`；返回 `{status}` |
| `POST` | `/api/plantnet/identify` | JSON：`{apiKey, image(DataURL), organ, lang}`；原样转发 PlantNet 响应 |

`/api/detect` 返回示例：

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

## 训练自己的模型

```bash
# 1. 从 Roboflow 下载数据集（需要自己的 API Key，走环境变量）
set ROBOFLOW_API_KEY=你的Key
python scripts/download_dataset.py

# 2. 训练
python scripts/train.py --data datasets/plants/data.yaml --epochs 50 --imgsz 640

# 3. 训练完 best.pt 会落在 runs/detect/train*/weights/，
#    重启 app.py 后会自动出现在前端模型下拉框里
```

另外两个脚本：`detect_image.py`（命令行批量检测）、`detect_webcam.py`（摄像头实时检测）。

## 测试

前端识别逻辑有一份可复现的单元测试（**不需要浏览器、不需要装依赖**）：

```bash
node tests/test_engine.js
```

它用 Node 的 `vm` 加载真实的 `web/js/app.js`，给 `document` / `localStorage` / `fetch` 打最小桩，直接验证三件事：

1. **引擎选择**：自动 / 云端 / 本地 × 有无 Key × 本地是否可用，各种组合的决策；
2. **结果适配**：本地 YOLOv8 的 `{class, confidence, bbox}` 是否正确映射成与 PlantNet 一致的 schema；
3. **空结果降级**：没有检测到目标时返回「无法识别」。

预期输出：

```
结果: 15 通过 / 0 失败
```

> 测的是真正会跑的那份 `app.js`，不是复制出来的逻辑，所以改坏了会直接测出来。

## 目录结构

```
plant-vision-studio/
├── app.py                     # Flask：静态页 + 本地检测 API + PlantNet 代理
├── web/                       # 前端（普通 HTML/CSS/JS，不走模板引擎）
│   ├── index.html             # 工作台（5 个页面区块）
│   ├── detect.html            # 本地检测页
│   ├── css/style.css          # 工作台样式
│   ├── css/detect.css         # 检测页样式
│   ├── js/app.js              # 工作台逻辑（导航、识别、图表、历史）
│   └── js/detect.js           # 检测页逻辑
├── scripts/                   # 训练 / 数据下载 / 命令行检测
├── tests/test_engine.js       # 前端识别逻辑的单元测试（node 直接跑）
├── runs/detect/plant_quick_train/   # 一次冒烟测试的训练产物（曲线 + coco128_smoke_test.pt）
├── docs/screenshots/          # 界面截图
└── requirements.txt
```

## 支持的图片格式

| 项 | 说明 |
|---|---|
| **可用格式** | `JPG` / `JPEG` / `PNG` / `WEBP` / `BMP` / `TIFF` |
| **单张上限** | 16 MB（服务端 `MAX_CONTENT_LENGTH`） |
| **尺寸处理** | 最长边超过 2000 px 时自动等比缩小 |
| **统一转码** | 服务端用 Pillow 统一转成 JPEG 再推理 / 送 PlantNet，所以 BMP、TIFF 这类也能直接用 |

两个引擎共用同一套格式支持：

- **本地检测**：上传后先 `cv2.imdecode`，失败则回落到 Pillow 解码；
- **云端识别**：图片先转 JPEG 再转发给 PlantNet（PlantNet 本身只稳定支持 JPEG / PNG）。

其他格式（如 GIF、HEIC）会返回 `400` 并提示支持的扩展名。

## ⚠️ 诚实说明（重要）

**1. 仓库里的权重是「冒烟测试权重」，不是植物检测模型**

`runs/detect/plant_quick_train/weights/coco128_smoke_test.pt` 是用 `yolov8n.pt` 在 **coco128** 上跑 **5 个 epoch**（imgsz=320、CPU、batch=8）得到的，目的是验证「训练 → 产出权重 → Web 推理」这条链路能跑通。
`datasets/` 没有随仓库提供，**我没有真正训练过植物检测模型**，所以本仓库不提供任何"植物检测准确率 / mAP"数字。

为了不让人误会，做了三件事：

1. 文件名从 `best.pt` 改成 **`coco128_smoke_test.pt`**；
2. **默认模型改成官方 `yolov8n.pt`**（COCO 80 类里含 `potted plant`，能真的框出盆栽）；
3. 前端下拉框里这个权重标注为 **`[冒烟测试·非植物模型]`**。

想看到"框出植物"的效果，两个办法：
- 用官方预训练 `yolov8n.pt`（已经是默认）—— 找一张盆栽照片上传即可；
- 或者按上一节用 Roboflow 数据集自己训练一个植物模型，训练完会自动出现在下拉框里。

**2. 云端识别是第三方 API，不是我训的模型**

物种识别能力全部来自 PlantNet，免费额度有限；**没有 Key 时把引擎切到「本地」或用「自动」即可用本地 YOLOv8 完成检测**，功能不会瘫痪，只是拿不到物种学名。

**3. 线上是精简版，和仓库完整版有差异**

公网部署为了省服务器内存，**只启用了云端 PlantNet 识别**，没有装 PyTorch / ultralytics，因此：

- 线上识别页没有「识别引擎」下拉，也没有 `/detect` 本地检测页；
- 仓库里的完整版包含引擎切换、本地 YOLOv8 检测、缺依赖时的降级提示；
- 两者共用同一套界面结构与数据模型，差异只在「启用了几个引擎」。

**4. 前端依赖 CDN**

Chart.js、Font Awesome、Google Fonts 都从 CDN 加载，离线环境下页面样式和图表会缺失。

**5. 数据存在浏览器里**

识别历史、设置都存在 `localStorage`，清缓存会丢，没有后端数据库。

## 常见问题

**Q：页面能打开，但一点识别就提示"连不上本地服务"？**

说明你是**直接双击 `index.html`** 打开的（地址栏是 `file:///...`）。这种打开方式下浏览器不允许发接口请求。
正确做法：

```bash
python app.py          # 或双击 start.bat
# 然后访问 http://127.0.0.1:5000/
```

页面启动时会探测 `/api/health`，连不上会在顶部弹出红色横幅告诉你原因。

**Q：填了 PlantNet Key，但提示"API Key 无效 / Bad token"？**

先用「设置 → 测试连接」验证一下，它实际请求的是 PlantNet 的 `/v2/projects`：

- 返回 `401` → Key 本身有问题：请到 [plantnet.org](https://plantnet.org) 确认 Key 是否启用、有没有复制多空格；
- 返回 `200` → Key 可用，识别失败就是别的原因（比如免费额度用完，会返回 `429`）。

**Q：提示"未安装 ultralytics"／本地检测用不了？**

本地引擎需要额外依赖（会连带装 PyTorch，**约 2.5 GB**）：

```bash
pip install ultralytics -i https://pypi.tuna.tsinghua.edu.cn/simple
```

装完**重启服务**即可。没装时程序不会报错崩溃：

- 页面顶部的「识别引擎」里，**本地选项会被置灰**并标注「未安装 ultralytics」；
- 引擎选「自动」时，因为没有 Key 且有本地不可用，会退回云端并提示先配 Key；
- `start.bat` 每次启动也会检测并提示这一条，但不会阻塞启动。

也就是说：**不装也能用**（走云端 PlantNet），装了才多出本地检测这条腿。

## 来源与版权

| 内容 | 来源 | 许可证 |
|---|---|---|
| 本地检测框架 | [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) | **AGPL-3.0** |
| 云端识别 | [PlantNet API](https://plantnet.org) | 第三方服务条款 |
| 图表 / 图标 | Chart.js · Font Awesome | MIT · CC BY 4.0 / OFL |
| Flask 服务、前端页面、训练脚本 | 本项目 | MIT（见 [LICENSE](LICENSE)） |

> 本仓库代码可用 MIT，但它依赖并封装了 AGPL-3.0 的 YOLOv8，若整体对外分发请遵守 AGPL 的要求。

## 许可

[MIT License](LICENSE) —— 由我编写的代码与文档可自由使用，保留版权声明即可。

第三方组件（YOLOv8 为 AGPL-3.0、PlantNet 服务条款、Chart.js 等 CDN 资源）的许可证与边界，见
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
