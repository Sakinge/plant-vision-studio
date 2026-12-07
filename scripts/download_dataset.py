"""
植物检测数据集下载脚本
支持两种来源：
  1. Roboflow Universe（推荐）— 自动下载 YOLO 格式标注
  2. Kaggle — 使用 kagglehub 下载

用法:
  python scripts/download_dataset.py                          # 默认 Roboflow
  python scripts/download_dataset.py --source roboflow        # Roboflow 数据集
  python scripts/download_dataset.py --source kaggle          # Kaggle 数据集
  python scripts/download_dataset.py --list                   # 列出内置数据集

Roboflow 首次使用：
  去 https://roboflow.com 注册免费账号 → Settings → Roboflow API → 复制 API Key
  运行脚本时会提示输入，或设置环境变量 ROBOFLOW_API_KEY
"""

import os
import sys
import argparse
from pathlib import Path

# 项目根目录
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATASETS_DIR = PROJECT_ROOT / "datasets"


# ============================================================
#  内置公开数据集列表
# ============================================================
# 这些是 Roboflow Universe 上的公开植物检测数据集
# 格式: (名称, 工作空间, 项目名, 版本号, 描述)
ROBOFLOW_DATASETS = {
    "plantdoc": {
        "workspace": "plantdoc",
        "project": "plantdoc",
        "version": 1,
        "description": "PlantDoc — 植物病害目标检测（叶片上的病斑）",
        "classes": ["healthy", "disease_scab", "disease_rust", "disease_powdery", "..."],
    },
    "weed-crop": {
        "workspace": "weeddetection",
        "project": "weed-detection",
        "version": 1,
        "description": "作物与杂草检测（农田场景）",
        "classes": ["crop", "weed"],
    },
    "cotton-weed": {
        "workspace": "cotton-weed-detection",
        "project": "cotton-weed-detection",
        "version": 1,
        "description": "棉花田杂草检测",
        "classes": ["cotton", "weed", "grass"],
    },
}

# Kaggle 数据集
KAGGLE_DATASETS = {
    "plantdoc-kaggle": {
        "dataset": "plantdoc/plantdoc-dataset",
        "description": "PlantDoc 数据集 (Kaggle 镜像)",
    },
    "global-wheat": {
        "dataset": "pestipeti/global-wheat-detection",
        "description": "全球小麦穗检测竞赛数据集",
    },
}


def list_datasets():
    """列出所有可用的内置数据集"""
    print("\n" + "=" * 65)
    print("  📦 可用的植物检测数据集")
    print("=" * 65)

    print("\n  [Roboflow Universe]（推荐，自动 YOLO 格式）")
    print("  " + "-" * 45)
    for key, info in ROBOFLOW_DATASETS.items():
        print(f"  • {key}")
        print(f"    {info['description']}")
        print(f"    工作空间: {info['workspace']} | 项目: {info['project']} | v{info['version']}")
        print()

    print("\n  [Kaggle]（可能需要手动转换标注格式）")
    print("  " + "-" * 45)
    for key, info in KAGGLE_DATASETS.items():
        print(f"  • {key} — {info['description']}")
        print(f"    kagglehub: {info['dataset']}")
        print()


def get_api_key():
    """获取 Roboflow API Key"""
    api_key = os.environ.get("ROBOFLOW_API_KEY", "")
    if api_key:
        print("✅ 从环境变量 ROBOFLOW_API_KEY 读取到 API Key")
        return api_key

    print("\n" + "=" * 55)
    print("  🔑 需要 Roboflow API Key")
    print("=" * 55)
    print("  1. 打开 https://app.roboflow.com 注册免费账号")
    print("  2. 登录后点击 Settings → Roboflow API")
    print("  3. 复制你的 Private API Key")
    print("  4. 粘贴到下方（不会显示在屏幕上）")
    print()
    print("  💡 也可以设置环境变量避免每次输入:")
    print("     set ROBOFLOW_API_KEY=你的key   (Windows cmd)")
    print("     $env:ROBOFLOW_API_KEY='你的key' (PowerShell)")
    print()

    api_key = input("  请输入 API Key: ").strip()
    if not api_key:
        print("❌ 未输入 API Key，退出")
        sys.exit(1)
    return api_key


def download_from_roboflow(dataset_name: str, api_key: str):
    """从 Roboflow Universe 下载数据集"""
    from roboflow import Roboflow

    if dataset_name not in ROBOFLOW_DATASETS:
        print(f"❌ 未知数据集: {dataset_name}")
        print(f"   可用数据集: {', '.join(ROBOFLOW_DATASETS.keys())}")
        print(f"   使用 --list 查看所有数据集")
        sys.exit(1)

    info = ROBOFLOW_DATASETS[dataset_name]

    print(f"\n📥 正在从 Roboflow 下载: {dataset_name}")
    print(f"   {info['description']}")
    print(f"   目标目录: {DATASETS_DIR / dataset_name}")

    rf = Roboflow(api_key=api_key)
    workspace = rf.workspace(info["workspace"])
    project = workspace.project(info["project"])
    version = project.version(info["version"])

    # 下载为 YOLOv8 格式
    dataset = version.download("yolov8", location=str(DATASETS_DIR / dataset_name))

    # 打印数据集信息
    dataset_path = DATASETS_DIR / dataset_name
    print(f"\n✅ 下载完成！")
    print(f"   路径: {dataset_path}")

    # 查找 data.yaml
    yaml_files = list(dataset_path.rglob("data.yaml"))
    if yaml_files:
        yaml_path = yaml_files[0]
        print(f"   配置文件: {yaml_path}")

        # 读取并显示数据集统计
        try:
            import yaml
            with open(yaml_path, "r", encoding="utf-8") as f:
                config = yaml.safe_load(f)
            print(f"   类别数: {config.get('nc', '?')}")
            print(f"   类别名: {config.get('names', '?')}")
        except Exception:
            pass

        # 统计图片数量
        for split in ["train", "val", "test"]:
            split_dir = dataset_path / split
            if split_dir.exists():
                img_count = len(list(split_dir.rglob("*.[jJ][pP][gG]")))
                img_count += len(list(split_dir.rglob("*.[pP][nN][gG]")))
                print(f"   {split}: ~{img_count} 张图片")
    else:
        print("   ⚠️ 未找到 data.yaml，请检查下载的文件结构")

    return dataset_path


def download_from_kaggle(dataset_name: str):
    """从 Kaggle 下载数据集"""
    import kagglehub

    if dataset_name not in KAGGLE_DATASETS:
        print(f"❌ 未知数据集: {dataset_name}")
        print(f"   可用数据集: {', '.join(KAGGLE_DATASETS.keys())}")
        print(f"   使用 --list 查看所有数据集")
        sys.exit(1)

    info = KAGGLE_DATASETS[dataset_name]

    print(f"\n📥 正在从 Kaggle 下载: {dataset_name}")
    print(f"   {info['description']}")

    # kagglehub 下载
    path = kagglehub.dataset_download(info["dataset"])

    print(f"\n✅ 下载完成！")
    print(f"   原始路径: {path}")

    # 复制到 datasets 目录
    import shutil
    target = DATASETS_DIR / dataset_name
    if target.exists():
        print(f"   ⚠️ 目标目录已存在: {target}")
        print(f"   使用 kagglehub 缓存路径: {path}")
    else:
        shutil.copytree(path, str(target))
        print(f"   已复制到: {target}")

    print(f"\n   ⚠️ Kaggle 数据集可能需要手动转换为 YOLO 格式")
    print(f"   请确保 datasets/{dataset_name}/ 下有 data.yaml 配置文件")
    return target


def main():
    parser = argparse.ArgumentParser(
        description="下载植物检测数据集 (Roboflow / Kaggle)"
    )
    parser.add_argument(
        "--source", "-s",
        choices=["roboflow", "kaggle"],
        default="roboflow",
        help="数据来源 (默认: roboflow)",
    )
    parser.add_argument(
        "--dataset", "-d",
        type=str,
        default=None,
        help="数据集名称（不指定则交互选择）",
    )
    parser.add_argument(
        "--list", "-l",
        action="store_true",
        help="列出所有可用数据集",
    )
    parser.add_argument(
        "--api-key", "-k",
        type=str,
        default=None,
        help="Roboflow API Key（也可设环境变量 ROBOFLOW_API_KEY）",
    )

    args = parser.parse_args()

    # 创建 datasets 目录
    DATASETS_DIR.mkdir(parents=True, exist_ok=True)

    # 列出数据集
    if args.list:
        list_datasets()
        return

    # 选择来源和数据集
    if args.source == "roboflow":
        datasets = ROBOFLOW_DATASETS
    else:
        datasets = KAGGLE_DATASETS

    # 选择数据集
    if args.dataset:
        dataset_name = args.dataset
    else:
        # 交互选择
        print(f"\n📋 可用的 {args.source} 数据集:")
        keys = list(datasets.keys())
        for i, key in enumerate(keys, 1):
            print(f"  [{i}] {key} — {datasets[key]['description']}")

        choice = input(f"\n  请选择 (1-{len(keys)}，默认 1): ").strip()
        try:
            idx = int(choice) - 1 if choice else 0
            dataset_name = keys[idx]
        except (ValueError, IndexError):
            print("❌ 无效选择")
            sys.exit(1)

    # 下载
    if args.source == "roboflow":
        api_key = args.api_key or get_api_key()
        download_from_roboflow(dataset_name, api_key)
    else:
        download_from_kaggle(dataset_name)

    print(f"\n🎉 准备完毕！接下来运行训练:")
    print(f"   python scripts/train.py --data datasets/{dataset_name}/data.yaml")


if __name__ == "__main__":
    main()
