"""Segment bright flame candidates and measure their contours."""

import cv2
import numpy as np
import pandas as pd

VIDEO_TYPES = ["mp4", "avi", "mov", "mkv"]


def flame_mask(frame, mode="otsu", threshold=200):
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) if frame.ndim == 3 else frame
    smooth = cv2.GaussianBlur(gray, (5, 5), 0)
    if mode == "otsu":
        threshold, method = 0, cv2.THRESH_BINARY | cv2.THRESH_OTSU
    else:
        method = cv2.THRESH_BINARY
    _, mask = cv2.threshold(smooth, threshold, 255, method)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    opened = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    return cv2.morphologyEx(opened, cv2.MORPH_CLOSE, kernel)


def metrics(mask, mm_per_px=None):
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None, None
    contour = max(contours, key=cv2.contourArea)
    area = cv2.contourArea(contour)
    perimeter = cv2.arcLength(contour, True)
    if area < 20 or perimeter == 0:
        return None, None

    x, y, width, height = cv2.boundingRect(contour)
    blob = np.zeros((height, width), dtype=np.uint8)
    cv2.drawContours(blob, [contour], -1, 1, -1, offset=(-x, -y))
    mirrored = blob[:, ::-1]
    unit, scale = ("px", 1) if mm_per_px is None else ("mm", mm_per_px)
    return {
        f"area_{unit}2": area * scale ** 2,
        f"perimeter_{unit}": perimeter * scale,
        "circularity": 4 * np.pi * area / perimeter ** 2,
        "symmetry": np.count_nonzero(blob & mirrored) / np.count_nonzero(blob | mirrored),
        f"width_{unit}": width * scale,
        f"height_{unit}": height * scale,
    }, contour


def overlay(frame, contour):
    preview = frame.copy()
    if contour is not None:
        cv2.drawContours(preview, [contour], -1, (0, 255, 0), 2)
    return preview


def probe_video(path, idx):
    cap = cv2.VideoCapture(str(path))
    try:
        count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, frame = cap.read()
        return count, frame if ok else None
    finally:
        cap.release()


def process_video(path, step=5, mm_per_px=None, mode="otsu", threshold=200, max_samples=2000):
    if step < 1 or max_samples < 1:
        raise ValueError("Sample interval and sample limit must be positive.")
    cap = cv2.VideoCapture(str(path))
    rows = []
    try:
        if not cap.isOpened():
            raise ValueError("Unable to open the selected video.")
        fps = cap.get(cv2.CAP_PROP_FPS)
        for frame_number in range(step * (max_samples - 1) + 1):
            if not cap.grab():
                break
            if frame_number % step:
                continue
            ok, frame = cap.retrieve()
            if not ok:
                break
            measured, _ = metrics(flame_mask(frame, mode, threshold), mm_per_px)
            if measured:
                rows.append({"frame": frame_number,
                             "time_s": frame_number / fps if fps > 0 else None, **measured})
    finally:
        cap.release()
    return pd.DataFrame(rows)
