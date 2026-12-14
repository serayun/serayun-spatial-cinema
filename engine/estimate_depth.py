#!/usr/bin/env python3
"""
SeraYun Spatial Cinema — Local 3D Depth-Map Estimator (Zero API Credits)
Uses Depth Anything V2 Small (ONNX) via onnxruntime + huggingface_hub.
"""
import argparse
import numpy as np
import cv2
import onnxruntime as ort
from huggingface_hub import hf_hub_download


def estimate_depth(image_path: str, out_path: str, repo_id: str = "onnx-community/depth-anything-v2-small"):
    model_path = hf_hub_download(repo_id=repo_id, filename="onnx/model.onnx")
    sess = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
    input_name = sess.get_inputs()[0].name

    bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
    if bgr is None:
        raise FileNotFoundError(f"Cannot read image: {image_path}")
    orig_h, orig_w = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

    # Depth Anything V2 standard 518x518 resize (multiples of 14) with ImageNet normalization
    inp_size = 518
    resized = cv2.resize(rgb, (inp_size, inp_size), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    norm = (resized - mean) / std
    tensor = np.transpose(norm, (2, 0, 1))[None, ...]  # (1, 3, 518, 518)

    pred = sess.run(None, {input_name: tensor})[0]
    depth = np.squeeze(pred).astype(np.float32)

    # Resize back to exact original aspect ratio & normalize robustly [0..1] (1.0 = nearest, 0.0 = farthest)
    depth = cv2.resize(depth, (orig_w, orig_h), interpolation=cv2.INTER_CUBIC)
    d_min, d_max = float(np.percentile(depth, 0.5)), float(np.percentile(depth, 99.5))
    depth_norm = np.clip((depth - d_min) / max(1e-6, d_max - d_min), 0.0, 1.0)

    # Gentle edge-preserving bilateral smooth to prevent jagged mesh spikes while keeping crisp cliff edges
    depth_u8 = (depth_norm * 255.0).astype(np.uint8)
    depth_smooth = cv2.bilateralFilter(depth_u8, d=7, sigmaColor=24, sigmaSpace=24)

    cv2.imwrite(out_path, depth_smooth)
    print(f"DEPTH_OK: {out_path} ({orig_w}x{orig_h}, range=[{d_min:.3f}, {d_max:.3f}])")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--image", required=True)
    p.add_argument("--out", required=True)
    args = p.parse_args()
    estimate_depth(args.image, args.out)


if __name__ == "__main__":
    main()
