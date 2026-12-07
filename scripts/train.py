"""
YOLOv8 目标检测训练脚本
针对 CPU 训练优化：使用 nano 模型 + 小分辨率 + 小 batch

用法:
  # 基础训练（使用下载好的数据集）
  python scripts/train.py --data datasets/plantdoc/data.yaml

  # 快速测试（3 epochs，验证流程是否正常）
  python scripts/train.py --data datasets/plantdoc/data.yaml --epochs 3

  # 完整训练（自定义参数）
  python scripts/train.py --data datasets/plantdoc/data.yaml --model yolov8s.pt --epochs 100 --imgsz 640

  # 使用 YOLOv5 模型（ultralytics 兼容）
  python scripts/train.py --data datasets/plantdoc/data.yaml --model yolov5nu.pt
"""

import argparse
import sys
from pathlib import Path

from ultralytics import YOLO


def main():
    parser = argparse.ArgumentParser(
        description="训练 YOLO 植物检测模型 (CPU 友好)"
    )
    parser.add_argument(
        "--data", "-d",
        type=str,
        required=True,
        help="数据集 data.yaml 路径",
    )
    parser.add_argument(
        "--model", "-m",
        type=str,
        default="yolov8n.pt",
        choices=[
            "yolov8n.pt", "yolov8s.pt", "yolov8m.pt", "yolov8l.pt", "yolov8x.pt",
            "yolov5nu.pt", "yolov5su.pt", "yolov5mu.pt", "yolov5lu.pt", "yolov5xu.pt",
        ],
        help="预训练模型 (默认: yolov8n.pt — nano 最轻量，适合 CPU)",
    )
    parser.add_argument(
        "--epochs", "-e",
        type=int,
        default=50,
        help="训练轮数 (默认: 50；CPU 建议先跑 3-5 测试流程)",
    )
    parser.add_argument(
        "--imgsz", "-s",
        type=int,
        default=320,
        help="图片分辨率 (默认: 320；CPU 建议 320-416)",
    )
    parser.add_argument(
        "--batch", "-b",
        type=int,
        default=4,
        help="Batch size (默认: 4；CPU 建议 2-8)",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cpu",
        help="训练设备 (默认: cpu；有 GPU 可改为 0 或 cuda)",
    )
    parser.add_argument(
        "--workers", "-w",
        type=int,
        default=2,
        help="数据加载进程数 (默认: 2；Windows 建议 0-4)",
    )
    parser.add_argument(
        "--name", "-n",
        type=str,
        default=None,
        help="实验名称（用于区分不同训练；默认自动命名）",
    )
    parser.add_argument(
        "--resume",
        action="store_true",
        help="从上次中断处继续训练",
    )

    args = parser.parse_args()

    # 验证数据集路径
    data_path = Path(args.data)
    if not data_path.exists():
        print(f"❌ 找不到数据配置文件: {data_path}")
        print(f"   请先运行下载脚本: python scripts/download_dataset.py")
        sys.exit(1)

    # 自动生成实验名称
    if args.name is None:
        dataset_name = data_path.parent.name
        model_name = Path(args.model).stem
        args.name = f"{dataset_name}_{model_name}_e{args.epochs}"

    print("=" * 55)
    print("  🌿 植物检测模型训练")
    print("=" * 55)
    print(f"  数据集:     {args.data}")
    print(f"  模型:       {args.model}")
    print(f"  训练轮数:   {args.epochs}")
    print(f"  图片尺寸:   {args.imgsz}")
    print(f"  Batch size: {args.batch}")
    print(f"  设备:       {args.device}")
    print(f"  实验名称:   {args.name}")
    print("=" * 55)

    # ⚠️ CPU 训练提示
    if args.device == "cpu":
        print("\n⚠️  检测到 CPU 训练模式")
        print(f"   预计时间: ~{args.epochs * 2}-{args.epochs * 8} 分钟（取决于数据集大小）")
        print("   💡 建议先跑 3 epochs 验证流程是否正常\n")

    # 加载模型
    print("📦 加载预训练模型...")
    model = YOLO(args.model)

    # 开始训练
    print("\n🚀 开始训练...\n")
    results = model.train(
        data=str(data_path.resolve()),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        workers=args.workers,
        name=args.name,
        resume=args.resume,
        # 以下为常用优化参数
        patience=20,          # 20 轮不提升则早停
        save=True,            # 保存模型
        save_period=10,       # 每 10 轮保存一次 checkpoint
        exist_ok=True,        # 允许覆盖同名实验
        pretrained=True,      # 使用预训练权重
        optimizer="auto",     # 自动选择优化器
        lr0=0.001,            # 初始学习率（CPU 训练建议用默认值）
        cos_lr=True,          # 余弦退火学习率
        close_mosaic=0,       # 关闭 mosaic 增强（CPU 训练简化）
    )

    # 打印结果
    print("\n" + "=" * 55)
    print("  ✅ 训练完成！")
    print("=" * 55)

    # 找到最佳模型
    runs_dir = Path("runs/detect") / args.name
    best_pt = runs_dir / "weights/best.pt"
    last_pt = runs_dir / "weights/last.pt"

    print(f"  最佳模型: {best_pt}")
    print(f"  最终模型: {last_pt}")
    print(f"  训练结果: {runs_dir}")
    print(f"    - results.csv   — 训练指标数据")
    print(f"    - results.png   — 训练曲线图")
    print(f"    - confusion_matrix.png — 混淆矩阵")
    print(f"    - val_batch*.jpg — 验证集预测结果可视化")
    print()
    print(f"  📸 测试模型:")
    print(f"   python scripts/detect_image.py --model {best_pt} --image 你的图片.jpg")


if __name__ == "__main__":
    main()
