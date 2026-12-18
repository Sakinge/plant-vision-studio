"""
YOLOv8 Object Detection Training Script
Optimized for CPU training: nano model + smaller resolution + small batch size.

Usage:
  # Basic training (using downloaded dataset)
  python scripts/train.py --data datasets/plantdoc/data.yaml

  # Quick test (3 epochs to verify pipeline)
  python scripts/train.py --data datasets/plantdoc/data.yaml --epochs 3

  # Full training (custom parameters)
  python scripts/train.py --data datasets/plantdoc/data.yaml --model yolov8s.pt --epochs 100 --imgsz 640

  # Use YOLOv5 model (ultralytics compatible)
  python scripts/train.py --data datasets/plantdoc/data.yaml --model yolov5nu.pt
"""

import argparse
import sys
from pathlib import Path

from ultralytics import YOLO


def main():
    parser = argparse.ArgumentParser(
        description="Train YOLO plant detection model (CPU-friendly)"
    )
    parser.add_argument(
        "--data", "-d",
        type=str,
        required=True,
        help="Path to dataset data.yaml",
    )
    parser.add_argument(
        "--model", "-m",
        type=str,
        default="yolov8n.pt",
        choices=[
            "yolov8n.pt", "yolov8s.pt", "yolov8m.pt", "yolov8l.pt", "yolov8x.pt",
            "yolov5nu.pt", "yolov5su.pt", "yolov5mu.pt", "yolov5lu.pt", "yolov5xu.pt",
        ],
        help="Pretrained model (default: yolov8n.pt — lightest nano model, ideal for CPU)",
    )
    parser.add_argument(
        "--epochs", "-e",
        type=int,
        default=50,
        help="Number of training epochs (default: 50; try 3-5 first on CPU)",
    )
    parser.add_argument(
        "--imgsz", "-s",
        type=int,
        default=320,
        help="Image resolution (default: 320; 320-416 recommended for CPU)",
    )
    parser.add_argument(
        "--batch", "-b",
        type=int,
        default=4,
        help="Batch size (default: 4; 2-8 recommended for CPU)",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cpu",
        help="Training device (default: cpu; use 0 or cuda for GPU)",
    )
    parser.add_argument(
        "--workers", "-w",
        type=int,
        default=2,
        help="Data loader workers (default: 2; 0-4 recommended on Windows)",
    )
    parser.add_argument(
        "--name", "-n",
        type=str,
        default=None,
        help="Experiment name (auto-generated if omitted)",
    )
    parser.add_argument(
        "--resume",
        action="store_true",
        help="Resume training from last checkpoint",
    )

    args = parser.parse_args()

    # Validate dataset path
    data_path = Path(args.data)
    if not data_path.exists():
        print(f"❌ Dataset config not found: {data_path}")
        print("   Please run download script first: python scripts/download_dataset.py")
        sys.exit(1)

    # Auto-generate experiment name
    if args.name is None:
        dataset_name = data_path.parent.name
        model_name = Path(args.model).stem
        args.name = f"{dataset_name}_{model_name}_e{args.epochs}"

    print("=" * 55)
    print("  🌿 Plant Detection Model Training")
    print("=" * 55)
    print(f"  Dataset:    {args.data}")
    print(f"  Model:      {args.model}")
    print(f"  Epochs:     {args.epochs}")
    print(f"  Image size: {args.imgsz}")
    print(f"  Batch size: {args.batch}")
    print(f"  Device:     {args.device}")
    print(f"  Experiment: {args.name}")
    print("=" * 55)

    # CPU training notice
    if args.device == "cpu":
        print("\n⚠️  CPU training mode detected")
        print(f"   Estimated time: ~{args.epochs * 2}-{args.epochs * 8} min (depends on dataset size)")
        print("   💡 Tip: run 3 epochs first to verify the pipeline\n")

    # Load model
    print("📦 Loading pretrained model...")
    model = YOLO(args.model)

    # Start training
    print("\n🚀 Starting training...\n")
    results = model.train(
        data=str(data_path.resolve()),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        workers=args.workers,
        name=args.name,
        resume=args.resume,
        # Common optimization parameters
        patience=20,          # Early stopping after 20 epochs without improvement
        save=True,            # Save checkpoints
        save_period=10,       # Save checkpoint every 10 epochs
        exist_ok=True,        # Allow overwriting existing experiment
        pretrained=True,      # Use pretrained weights
        optimizer="auto",     # Auto-select optimizer
        lr0=0.001,            # Initial learning rate (default recommended for CPU)
        cos_lr=True,          # Cosine annealing learning rate
        close_mosaic=0,       # Disable mosaic augmentation (simplified for CPU)
    )

    # Print results
    print("\n" + "=" * 55)
    print("  ✅ Training complete!")
    print("=" * 55)

    # Locate best model
    runs_dir = Path("runs/detect") / args.name
    best_pt = runs_dir / "weights/best.pt"
    last_pt = runs_dir / "weights/last.pt"

    print(f"  Best model:  {best_pt}")
    print(f"  Last model:  {last_pt}")
    print(f"  Results dir: {runs_dir}")
    print("    - results.csv   — Training metrics")
    print("    - results.png   — Training curves")
    print("    - confusion_matrix.png — Confusion matrix")
    print("    - val_batch*.jpg — Validation predictions")
    print()
    print("  📸 Test model:")
    print(f"   python scripts/detect_image.py --model {best_pt} --image your_image.jpg")


if __name__ == "__main__":
    main()
