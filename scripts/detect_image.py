"""
Image Object Detection Script
Runs plant detection and visualization using a trained YOLO model.

Usage:
  # Single image detection
  python scripts/detect_image.py --model runs/detect/train/weights/best.pt --image test.jpg

  # Batch detection on a folder
  python scripts/detect_image.py --model best.pt --image ./test_images/

  # Custom confidence threshold
  python scripts/detect_image.py --model best.pt --image test.jpg --conf 0.5

  # Save results to a specific directory
  python scripts/detect_image.py --model best.pt --image test.jpg --output ./results/

  # Use pretrained model (no training required)
  python scripts/detect_image.py --model yolov8n.pt --image test.jpg
"""

import argparse
import sys
from pathlib import Path

import cv2
from ultralytics import YOLO


def detect_single_image(model: YOLO, image_path: Path, conf: float, save_dir: Path, show: bool):
    """Run object detection on a single image."""
    print(f"🔍 Detecting: {image_path.name}")

    # Inference
    results = model(str(image_path), conf=conf, verbose=False)[0]

    # Draw bounding boxes
    annotated = results.plot()  # BGR numpy array

    # Print detection results
    boxes = results.boxes
    if boxes is not None and len(boxes) > 0:
        print(f"   Detected {len(boxes)} object(s):")
        for i, box in enumerate(boxes):
            cls_id = int(box.cls[0])
            cls_name = results.names[cls_id] if results.names else str(cls_id)
            confidence = float(box.conf[0])
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            print(f"   [{i+1}] {cls_name} | Confidence: {confidence:.2%} | "
                  f"Box: ({x1:.0f}, {y1:.0f}) -> ({x2:.0f}, {y2:.0f})")
    else:
        print("   ⚠️ No objects detected (try lowering --conf)")

    # Save
    save_path = save_dir / f"{image_path.stem}_detected{image_path.suffix}"
    cv2.imwrite(str(save_path), annotated)
    print(f"   💾 Saved: {save_path}")

    # Display (optional)
    if show:
        cv2.imshow("Plant Detection", annotated)
        print("   Press any key to close window...")
        cv2.waitKey(0)
        cv2.destroyAllWindows()

    return results


def main():
    parser = argparse.ArgumentParser(
        description="Plant Object Detection — Image Inference"
    )
    parser.add_argument(
        "--model", "-m",
        type=str,
        required=True,
        help="Model path (.pt file) or pretrained model name (e.g. yolov8n.pt)",
    )
    parser.add_argument(
        "--image", "-i",
        type=str,
        required=True,
        help="Image path or directory of images",
    )
    parser.add_argument(
        "--conf", "-c",
        type=float,
        default=0.25,
        help="Confidence threshold (default: 0.25; lower to 0.1 for more detections)",
    )
    parser.add_argument(
        "--output", "-o",
        type=str,
        default=None,
        help="Output directory (default: same dir as image or ./outputs/detect)",
    )
    parser.add_argument(
        "--show", "-s",
        action="store_true",
        help="Show detection result window",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cpu",
        help="Inference device (default: cpu)",
    )

    args = parser.parse_args()

    # Load model
    print(f"📦 Loading model: {args.model}")
    model = YOLO(args.model)
    model.to(args.device)

    # Print model classes
    if hasattr(model, "names") and model.names:
        print(f"   Classes: {len(model.names)}")
        print(f"   Names: {model.names}")

    # Find images
    image_path = Path(args.image)
    if not image_path.exists():
        print(f"❌ Image path not found: {args.image}")
        sys.exit(1)

    if image_path.is_file():
        images = [image_path]
    else:
        # Directory: collect all images
        extensions = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".webp"}
        images = sorted([p for p in image_path.iterdir() if p.suffix.lower() in extensions])
        if not images:
            print(f"❌ No image files found in {image_path}")
            sys.exit(1)
        print(f"📁 Found {len(images)} image(s)")

    # Output directory
    if args.output:
        save_dir = Path(args.output)
    elif image_path.is_file():
        save_dir = image_path.parent
    else:
        save_dir = Path("./outputs/detect")
    save_dir.mkdir(parents=True, exist_ok=True)

    # Detect each image
    print(f"\n{'=' * 50}")
    for img in images:
        detect_single_image(model, img, args.conf, save_dir, args.show)
    print(f"{'=' * 50}")
    print(f"\n✅ All done! Results saved to: {save_dir}")


if __name__ == "__main__":
    main()
