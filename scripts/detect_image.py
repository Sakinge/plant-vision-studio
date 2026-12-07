"""
图片目标检测脚本
使用训练好的模型对图片进行植物检测并可视化

用法:
  # 单张图片检测
  python scripts/detect_image.py --model runs/detect/train/weights/best.pt --image test.jpg

  # 批量检测文件夹
  python scripts/detect_image.py --model best.pt --image ./test_images/

  # 使用置信度阈值
  python scripts/detect_image.py --model best.pt --image test.jpg --conf 0.5

  # 保存结果到指定目录
  python scripts/detect_image.py --model best.pt --image test.jpg --output ./results/

  # 使用预训练模型（无需训练，直接测试通用检测）
  python scripts/detect_image.py --model yolov8n.pt --image test.jpg
"""

import argparse
import sys
from pathlib import Path

import cv2
from ultralytics import YOLO


def detect_single_image(model: YOLO, image_path: Path, conf: float, save_dir: Path, show: bool):
    """对单张图片做目标检测"""
    print(f"🔍 检测: {image_path.name}")

    # 推理
    results = model(str(image_path), conf=conf, verbose=False)[0]

    # 绘制检测框
    annotated = results.plot()  # BGR numpy array

    # 打印检测结果
    boxes = results.boxes
    if boxes is not None and len(boxes) > 0:
        print(f"   检测到 {len(boxes)} 个目标:")
        for i, box in enumerate(boxes):
            cls_id = int(box.cls[0])
            cls_name = results.names[cls_id] if results.names else str(cls_id)
            confidence = float(box.conf[0])
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            print(f"   [{i+1}] {cls_name} | 置信度: {confidence:.2%} | "
                  f"位置: ({x1:.0f}, {y1:.0f}) → ({x2:.0f}, {y2:.0f})")
    else:
        print(f"   ⚠️ 未检测到任何目标（可降低 --conf 阈值重试）")

    # 保存
    save_path = save_dir / f"{image_path.stem}_detected{image_path.suffix}"
    cv2.imwrite(str(save_path), annotated)
    print(f"   💾 已保存: {save_path}")

    # 显示（可选）
    if show:
        cv2.imshow("Plant Detection", annotated)
        print("   按任意键关闭窗口...")
        cv2.waitKey(0)
        cv2.destroyAllWindows()

    return results


def main():
    parser = argparse.ArgumentParser(
        description="植物目标检测 — 图片推理"
    )
    parser.add_argument(
        "--model", "-m",
        type=str,
        required=True,
        help="模型路径 (.pt 文件) 或预训练模型名 (如 yolov8n.pt)",
    )
    parser.add_argument(
        "--image", "-i",
        type=str,
        required=True,
        help="图片路径 或 图片文件夹路径",
    )
    parser.add_argument(
        "--conf", "-c",
        type=float,
        default=0.25,
        help="置信度阈值 (默认: 0.25；想看到更多结果可降低到 0.1)",
    )
    parser.add_argument(
        "--output", "-o",
        type=str,
        default=None,
        help="结果保存目录 (默认: 与图片同目录或 ./outputs)",
    )
    parser.add_argument(
        "--show", "-s",
        action="store_true",
        help="显示检测结果窗口",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cpu",
        help="推理设备 (默认: cpu)",
    )

    args = parser.parse_args()

    # 加载模型
    print(f"📦 加载模型: {args.model}")
    model = YOLO(args.model)
    model.to(args.device)

    # 显示模型类别
    if hasattr(model, "names") and model.names:
        print(f"   类别数: {len(model.names)}")
        print(f"   类别: {model.names}")

    # 查找图片
    image_path = Path(args.image)
    if not image_path.exists():
        print(f"❌ 找不到图片路径: {args.image}")
        sys.exit(1)

    if image_path.is_file():
        images = [image_path]
    else:
        # 文件夹：收集所有图片
        extensions = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".webp"}
        images = sorted([p for p in image_path.iterdir() if p.suffix.lower() in extensions])
        if not images:
            print(f"❌ 在 {image_path} 中找不到图片文件")
            sys.exit(1)
        print(f"📁 找到 {len(images)} 张图片")

    # 输出目录
    if args.output:
        save_dir = Path(args.output)
    elif image_path.is_file():
        save_dir = image_path.parent
    else:
        save_dir = Path("./outputs/detect")
    save_dir.mkdir(parents=True, exist_ok=True)

    # 对每张图片检测
    print(f"\n{'=' * 50}")
    for img in images:
        detect_single_image(model, img, args.conf, save_dir, args.show)
    print(f"{'=' * 50}")
    print(f"\n✅ 全部完成！结果保存在: {save_dir}")


if __name__ == "__main__":
    main()
