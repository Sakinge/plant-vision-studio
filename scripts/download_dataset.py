"""
Plant Detection Dataset Download Script
Supports two sources:
  1. Roboflow Universe (recommended) — automatically downloads YOLO-format annotations
  2. Kaggle — downloads via kagglehub

Usage:
  python scripts/download_dataset.py                          # Default: Roboflow
  python scripts/download_dataset.py --source roboflow        # Roboflow datasets
  python scripts/download_dataset.py --source kaggle          # Kaggle datasets
  python scripts/download_dataset.py --list                   # List built-in datasets

First-time Roboflow setup:
  Register at https://roboflow.com -> Settings -> Roboflow API -> Copy Private API Key
  You will be prompted when running, or set the ROBOFLOW_API_KEY environment variable.
"""

import os
import sys
import argparse
from pathlib import Path

# Project root
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATASETS_DIR = PROJECT_ROOT / "datasets"


# ============================================================
#  Built-in Public Datasets
# ============================================================
# Public plant detection datasets on Roboflow Universe
ROBOFLOW_DATASETS = {
    "plantdoc": {
        "workspace": "plantdoc",
        "project": "plantdoc",
        "version": 1,
        "description": "PlantDoc — Plant disease object detection (leaf lesions)",
        "classes": ["healthy", "disease_scab", "disease_rust", "disease_powdery", "..."],
    },
    "weed-crop": {
        "workspace": "weeddetection",
        "project": "weed-detection",
        "version": 1,
        "description": "Crop and weed detection (farmland scenes)",
        "classes": ["crop", "weed"],
    },
    "cotton-weed": {
        "workspace": "cotton-weed-detection",
        "project": "cotton-weed-detection",
        "version": 1,
        "description": "Cotton field weed detection",
        "classes": ["cotton", "weed", "grass"],
    },
}

# Kaggle datasets
KAGGLE_DATASETS = {
    "plantdoc-kaggle": {
        "dataset": "plantdoc/plantdoc-dataset",
        "description": "PlantDoc dataset (Kaggle mirror)",
    },
    "global-wheat": {
        "dataset": "pestipeti/global-wheat-detection",
        "description": "Global Wheat Head Detection competition dataset",
    },
}


def list_datasets():
    """List all available built-in datasets."""
    print("\n" + "=" * 65)
    print("  📦 Available Plant Detection Datasets")
    print("=" * 65)

    print("\n  [Roboflow Universe] (Recommended, automatic YOLO format)")
    print("  " + "-" * 45)
    for key, info in ROBOFLOW_DATASETS.items():
        print(f"  • {key}")
        print(f"    {info['description']}")
        print(f"    Workspace: {info['workspace']} | Project: {info['project']} | v{info['version']}")
        print()

    print("\n  [Kaggle] (May require manual annotation format conversion)")
    print("  " + "-" * 45)
    for key, info in KAGGLE_DATASETS.items():
        print(f"  • {key} — {info['description']}")
        print(f"    kagglehub: {info['dataset']}")
        print()


def get_api_key():
    """Get Roboflow API Key."""
    api_key = os.environ.get("ROBOFLOW_API_KEY", "")
    if api_key:
        print("✅ Loaded API Key from ROBOFLOW_API_KEY environment variable")
        return api_key

    print("\n" + "=" * 55)
    print("  🔑 Roboflow API Key Required")
    print("=" * 55)
    print("  1. Sign up for free at https://app.roboflow.com")
    print("  2. Go to Settings -> Roboflow API")
    print("  3. Copy your Private API Key")
    print("  4. Paste it below")
    print()
    print("  💡 You can also set an environment variable:")
    print("     set ROBOFLOW_API_KEY=your_key   (Windows cmd)")
    print("     $env:ROBOFLOW_API_KEY='your_key' (PowerShell)")
    print()

    api_key = input("  Enter API Key: ").strip()
    if not api_key:
        print("❌ No API Key entered, exiting")
        sys.exit(1)
    return api_key


def download_from_roboflow(dataset_name: str, api_key: str):
    """Download dataset from Roboflow Universe."""
    from roboflow import Roboflow

    if dataset_name not in ROBOFLOW_DATASETS:
        print(f"❌ Unknown dataset: {dataset_name}")
        print(f"   Available datasets: {', '.join(ROBOFLOW_DATASETS.keys())}")
        print("   Use --list to view all datasets")
        sys.exit(1)

    info = ROBOFLOW_DATASETS[dataset_name]

    print(f"\n📥 Downloading from Roboflow: {dataset_name}")
    print(f"   {info['description']}")
    print(f"   Target directory: {DATASETS_DIR / dataset_name}")

    rf = Roboflow(api_key=api_key)
    workspace = rf.workspace(info["workspace"])
    project = workspace.project(info["project"])
    version = project.version(info["version"])

    # Download in YOLOv8 format
    dataset = version.download("yolov8", location=str(DATASETS_DIR / dataset_name))

    # Print dataset info
    dataset_path = DATASETS_DIR / dataset_name
    print("\n✅ Download complete!")
    print(f"   Path: {dataset_path}")

    # Find data.yaml
    yaml_files = list(dataset_path.rglob("data.yaml"))
    if yaml_files:
        yaml_path = yaml_files[0]
        print(f"   Config file: {yaml_path}")

        # Read and display dataset stats
        try:
            import yaml
            with open(yaml_path, "r", encoding="utf-8") as f:
                config = yaml.safe_load(f)
            print(f"   Classes (nc): {config.get('nc', '?')}")
            print(f"   Class names: {config.get('names', '?')}")
        except Exception:
            pass

        # Count images
        for split in ["train", "val", "test"]:
            split_dir = dataset_path / split
            if split_dir.exists():
                img_count = len(list(split_dir.rglob("*.[jJ][pP][gG]")))
                img_count += len(list(split_dir.rglob("*.[pP][nN][gG]")))
                print(f"   {split}: ~{img_count} images")
    else:
        print("   ⚠️ data.yaml not found; please check the downloaded directory structure")

    return dataset_path


def download_from_kaggle(dataset_name: str):
    """Download dataset from Kaggle."""
    import kagglehub

    if dataset_name not in KAGGLE_DATASETS:
        print(f"❌ Unknown dataset: {dataset_name}")
        print(f"   Available datasets: {', '.join(KAGGLE_DATASETS.keys())}")
        print("   Use --list to view all datasets")
        sys.exit(1)

    info = KAGGLE_DATASETS[dataset_name]

    print(f"\n📥 Downloading from Kaggle: {dataset_name}")
    print(f"   {info['description']}")

    # kagglehub download
    path = kagglehub.dataset_download(info["dataset"])

    print("\n✅ Download complete!")
    print(f"   Original path: {path}")

    # Copy to datasets directory
    import shutil
    target = DATASETS_DIR / dataset_name
    if target.exists():
        print(f"   ⚠️ Target directory already exists: {target}")
        print(f"   Using kagglehub cache path: {path}")
    else:
        shutil.copytree(path, str(target))
        print(f"   Copied to: {target}")

    print("\n   ⚠️ Kaggle datasets may require manual conversion to YOLO format")
    print(f"   Ensure datasets/{dataset_name}/ contains a data.yaml config file")
    return target


def main():
    parser = argparse.ArgumentParser(
        description="Download plant detection datasets (Roboflow / Kaggle)"
    )
    parser.add_argument(
        "--source", "-s",
        choices=["roboflow", "kaggle"],
        default="roboflow",
        help="Data source (default: roboflow)",
    )
    parser.add_argument(
        "--dataset", "-d",
        type=str,
        default=None,
        help="Dataset name (interactive prompt if omitted)",
    )
    parser.add_argument(
        "--list", "-l",
        action="store_true",
        help="List all available datasets",
    )
    parser.add_argument(
        "--api-key", "-k",
        type=str,
        default=None,
        help="Roboflow API Key (or set ROBOFLOW_API_KEY env var)",
    )

    args = parser.parse_args()

    # Create datasets directory
    DATASETS_DIR.mkdir(parents=True, exist_ok=True)

    # List datasets
    if args.list:
        list_datasets()
        return

    # Select source and dataset
    if args.source == "roboflow":
        datasets = ROBOFLOW_DATASETS
    else:
        datasets = KAGGLE_DATASETS

    # Select dataset
    if args.dataset:
        dataset_name = args.dataset
    else:
        # Interactive selection
        print(f"\n📋 Available {args.source} datasets:")
        keys = list(datasets.keys())
        for i, key in enumerate(keys, 1):
            print(f"  [{i}] {key} — {datasets[key]['description']}")

        choice = input(f"\n  Select (1-{len(keys)}, default 1): ").strip()
        try:
            idx = int(choice) - 1 if choice else 0
            dataset_name = keys[idx]
        except (ValueError, IndexError):
            print("❌ Invalid selection")
            sys.exit(1)

    # Download
    if args.source == "roboflow":
        api_key = args.api_key or get_api_key()
        download_from_roboflow(dataset_name, api_key)
    else:
        download_from_kaggle(dataset_name)

    print("\n🎉 Ready! Next, run training:")
    print(f"   python scripts/train.py --data datasets/{dataset_name}/data.yaml")


if __name__ == "__main__":
    main()
