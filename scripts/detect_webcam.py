"""
Real-Time Webcam Plant Detection Script
Runs real-time object detection using a trained YOLO model.

Usage:
  python scripts/detect_webcam.py --model runs/detect/train/weights/best.pt

  # Specify camera index (default: 0)
  python scripts/detect_webcam.py --model best.pt --camera 1

  # Adjust confidence threshold
  python scripts/detect_webcam.py --model best.pt --conf 0.5

  # Use pretrained model (test general detection)
  python scripts/detect_webcam.py --model yolov8n.pt

Shortcuts:
  Q or ESC — Quit
  S        — Save screenshot of current frame
"""

import argparse
import sys
from datetime import datetime
from pathlib import Path

import cv2
from ultralytics import YOLO


def main():
    parser = argparse.ArgumentParser(
        description="Real-Time Plant Object Detection — Webcam"
    )
    parser.add_argument(
        "--model", "-m",
        type=str,
        required=True,
        help="Model path (.pt file) or pretrained model name (e.g. yolov8n.pt)",
    )
    parser.add_argument(
        "--camera", "-c",
        type=int,
        default=0,
        help="Camera index (default: 0)",
    )
    parser.add_argument(
        "--conf",
        type=float,
        default=0.30,
        help="Confidence threshold (default: 0.30)",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cpu",
        help="Inference device (default: cpu)",
    )
    parser.add_argument(
        "--output", "-o",
        type=str,
        default="./outputs/webcam",
        help="Screenshot output directory (default: ./outputs/webcam)",
    )

    args = parser.parse_args()

    # Load model
    print(f"📦 Loading model: {args.model}")
    model = YOLO(args.model)
    model.to(args.device)

    if hasattr(model, "names") and model.names:
        print(f"   Classes: {model.names}")

    # Open webcam
    print(f"\n📷 Opening camera #{args.camera}...")
    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        print(f"❌ Unable to open camera #{args.camera}")
        sys.exit(1)

    # Set resolution
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

    # Screenshot directory
    save_dir = Path(args.output)
    save_dir.mkdir(parents=True, exist_ok=True)

    print("\n🌿 Real-time detection running...")
    print("   Q/ESC — Quit | S — Screenshot")
    print(f"   Screenshots saved to: {save_dir}\n")

    frame_count = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            print("⚠️ Failed to read frame")
            break

        frame_count += 1

        # Inference (every 2 frames for smoother playback)
        if frame_count % 2 == 1:
            results = model(frame, conf=args.conf, verbose=False)[0]
            annotated = results.plot()
        else:
            annotated = frame

        # Draw FPS / controls hint
        cv2.putText(
            annotated,
            f"Press Q to quit | S to screenshot | conf={args.conf}",
            (10, 25),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (0, 255, 0),
            2,
        )

        # Draw detection count
        if hasattr(results, "boxes") and results.boxes is not None:
            count = len(results.boxes)
            cv2.putText(
                annotated,
                f"Detected: {count}",
                (10, 55),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (0, 255, 255),
                2,
            )

        cv2.imshow("Plant Detection - Webcam", annotated)
        key = cv2.waitKey(1) & 0xFF

        # Key handling
        if key == ord("q") or key == 27:  # Q or ESC
            print("👋 Exiting detection")
            break
        elif key == ord("s"):  # S for screenshot
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            screenshot_path = save_dir / f"screenshot_{timestamp}.jpg"
            cv2.imwrite(str(screenshot_path), annotated)
            print(f"📸 Screenshot saved: {screenshot_path}")

    # Cleanup
    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
