"""
Face pass for Twin Video clips. Reads frames from ffmpeg and prints one JSON object on stdout.

    python3 face.py --video clip.mp4 --models DIR --width W --height H [--fps 5] [--embed 8]

For each sampled frame: how many faces YuNet finds, the main face's box and landmarks (normalized),
how bright each half of the face is, how different the mouth area looks from the clip's usual mouth,
and how much the picture moved since the last sample. With --embed N it also returns the SFace
embedding of the N clearest faces, averaged and normalized, for matching the person across clips.

Runs with the system ffmpeg. Needs opencv-python (4.8 or later) and numpy. Prints nothing else.
"""

import argparse
import json
import subprocess
import sys

import cv2
import numpy as np

SCORE = 0.6
MOUTH_PATCH = 24


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", required=True)
    parser.add_argument("--models", required=True)
    parser.add_argument("--width", type=int, required=True)
    parser.add_argument("--height", type=int, required=True)
    parser.add_argument("--fps", type=float, default=5.0)
    parser.add_argument("--embed", type=int, default=0)
    args = parser.parse_args()

    width, height = args.width, args.height
    detector = cv2.FaceDetectorYN.create(f"{args.models}/yunet.onnx", "", (width, height), SCORE, 0.3, 5000)
    recognizer = cv2.FaceRecognizerSF.create(f"{args.models}/sface.onnx", "") if args.embed > 0 else None

    ffmpeg = subprocess.Popen(
        [
            "ffmpeg", "-v", "error", "-i", args.video,
            "-vf", f"fps={args.fps},scale={width}:{height}",
            "-f", "rawvideo", "-pix_fmt", "bgr24", "-",
        ],
        stdout=subprocess.PIPE,
    )
    frame_bytes = width * height * 3
    frames = []
    mouths = []
    candidates = []
    previous = None
    index = 0
    while True:
        raw = ffmpeg.stdout.read(frame_bytes)
        if len(raw) < frame_bytes:
            break
        image = np.frombuffer(raw, dtype=np.uint8).reshape((height, width, 3))
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        small = cv2.resize(gray, (64, int(64 * height / width)), interpolation=cv2.INTER_AREA).astype(np.float32)
        motion = float(np.mean(np.abs(small - previous))) if previous is not None else 0.0
        previous = small

        _, faces = detector.detect(image)
        faces = [] if faces is None else [face for face in faces if face[14] >= SCORE]
        faces.sort(key=lambda face: face[2] * face[3], reverse=True)
        record = {"t": round(index / args.fps, 3), "faces": len(faces), "motion": round(motion, 3)}
        if faces:
            face = faces[0]
            x, y, w, h = (float(value) for value in face[0:4])
            record["box"] = [round(x / width, 4), round(y / height, 4), round(w / width, 4), round(h / height, 4)]
            record["score"] = round(float(face[14]), 3)
            # A second face counts only when it is a real presence, not a poster or a reflection far behind.
            record["others"] = sum(1 for other in faces[1:] if other[2] * other[3] >= 0.25 * w * h)
            x0, y0 = max(0, int(x)), max(0, int(y))
            x1, y1 = min(width, int(x + w)), min(height, int(y + h))
            if x1 - x0 > 8 and y1 - y0 > 8:
                crop = gray[y0:y1, x0:x1]
                half = crop.shape[1] // 2
                left, right = float(np.mean(crop[:, :half])), float(np.mean(crop[:, half:]))
                record["light"] = [round(left, 1), round(right, 1)]
            # Landmarks 3 and 4 are the mouth corners.
            mx = (face[10] + face[12]) / 2
            my = (face[11] + face[13]) / 2
            span = max(8.0, abs(face[12] - face[10]) * 0.8)
            mx0, my0 = int(max(0, mx - span)), int(max(0, my - span * 0.6))
            mx1, my1 = int(min(width, mx + span)), int(min(height, my + span * 0.6))
            if mx1 - mx0 > 4 and my1 - my0 > 4:
                patch = cv2.resize(image[my0:my1, mx0:mx1], (MOUTH_PATCH, MOUTH_PATCH // 2), interpolation=cv2.INTER_AREA)
                mouths.append((len(frames), patch.astype(np.float32)))
            if recognizer is not None:
                candidates.append((float(face[14]) * w * h, image, face))
        frames.append(record)
        index += 1
    ffmpeg.wait()

    # How far each frame's mouth area is from the clip's usual mouth. A hand or a mic in front of it stands out.
    if len(mouths) >= 3:
        median = np.median(np.stack([patch for _, patch in mouths]), axis=0)
        for frame_index, patch in mouths:
            frames[frame_index]["mouthDiff"] = round(float(np.mean(np.abs(patch - median))), 2)

    result = {"fps": args.fps, "width": width, "height": height, "frames": frames}
    if recognizer is not None and candidates:
        candidates.sort(key=lambda item: item[0], reverse=True)
        features = []
        for _, image, face in candidates[: args.embed]:
            aligned = recognizer.alignCrop(image, face)
            feature = recognizer.feature(aligned).flatten()
            norm = np.linalg.norm(feature)
            if norm > 0:
                features.append(feature / norm)
        if features:
            mean = np.mean(np.stack(features), axis=0)
            mean = mean / (np.linalg.norm(mean) or 1.0)
            result["embedding"] = [round(float(value), 5) for value in mean]
    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main()
