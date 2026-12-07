"""
摄像头实时植物检测脚本
使用训练好的模型进行实时目标检测

用法:
  python scripts/detect_webcam.py --model runs/detect/train/weights/best.pt

  # 指定摄像头（默认 0）
  python scripts/detect_webcam.py --model best.pt --camera 1

  # 调整置信度阈值
  python scripts/detect_webcam.py --model best.pt --conf 0.5

  # 使用预训练模型（测试通用检测）
  python scripts/detect_webcam.py --model yolov8n.pt

快捷键:
  Q 或 ESC — 退出
  S        — 截图保存当前画面
"""

import argparse
import sys
from datetime import datetime
from pathlib import Path

import cv2
from ultralytics import YOLO


def main():
    parser = argparse.ArgumentParser(
        description="植物实时目标检测 — 摄像头"
    )
    parser.add_argument(
        "--model", "-m",
        type=str,
        required=True,
        help="模型路径 (.pt) 或预训练模型名 (如 yolov8n.pt)",
    )
    parser.add_argument(
        "--camera", "-c",
        type=int,
        default=0,
        help="摄像头编号 (默认: 0)",
    )
    parser.add_argument(
        "--conf",
        type=float,
        default=0.30,
        help="置信度阈值 (默认: 0.30)",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cpu",
        help="推理设备 (默认: cpu)",
    )
    parser.add_argument(
        "--output", "-o",
        type=str,
        default="./outputs/webcam",
        help="截图保存目录 (默认: ./outputs/webcam)",
    )

    args = parser.parse_args()

    # 加载模型
    print(f"📦 加载模型: {args.model}")
    model = YOLO(args.model)
    model.to(args.device)

    if hasattr(model, "names") and model.names:
        print(f"   类别: {model.names}")

    # 打开摄像头
    print(f"\n📷 打开摄像头 #{args.camera}...")
    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        print(f"❌ 无法打开摄像头 #{args.camera}")
        sys.exit(1)

    # 设置分辨率
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

    # 截图保存目录
    save_dir = Path(args.output)
    save_dir.mkdir(parents=True, exist_ok=True)

    print(f"\n🌿 实时检测中...")
    print(f"   Q/ESC — 退出 | S — 截图")
    print(f"   截图保存到: {save_dir}\n")

    frame_count = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            print("⚠️ 读取帧失败")
            break

        frame_count += 1

        # 推理（每 2 帧推理一次以提升流畅度）
        if frame_count % 2 == 1:
            results = model(frame, conf=args.conf, verbose=False)[0]
            annotated = results.plot()
        else:
            annotated = frame

        # 显示 FPS 提示
        cv2.putText(
            annotated,
            f"Press Q to quit | S to screenshot | conf={args.conf}",
            (10, 25),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (0, 255, 0),
            2,
        )

        # 显示检测数量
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

        # 按键处理
        if key == ord("q") or key == 27:  # Q 或 ESC
            print("👋 退出检测")
            break
        elif key == ord("s"):  # S 截图
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            screenshot_path = save_dir / f"screenshot_{timestamp}.jpg"
            cv2.imwrite(str(screenshot_path), annotated)
            print(f"📸 截图保存: {screenshot_path}")

    # 清理
    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
