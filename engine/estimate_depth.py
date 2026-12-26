#!/usr/bin/env python3
"""
SeraYun Spatial Cinema v2.1 — Local 3D Depth-Map Estimator (0 Cloud API Credits)
Uses Depth Anything V2 Small (ONNX) via onnxruntime + huggingface_hub.
Note: Downloads model weights (~99 MB) once on first run into the local Hugging Face cache;
subsequent runs execute 100% offline on local CPU/GPU.
"""
import os
import sys
import argparse
import numpy as np
import cv2
import onnxruntime as ort
from huggingface_hub import hf_hub_download


def select_providers(device: str = "auto"):
    avail = ort.get_available_providers()
    if device == "cuda":
        if "CUDAExecutionProvider" not in avail:
            raise RuntimeError(f"CUDAExecutionProvider requested but not available. Installed providers: {avail}")
        return ["CUDAExecutionProvider", "CPUExecutionProvider"]
    if device == "auto" and "CUDAExecutionProvider" in avail:
        return ["CUDAExecutionProvider", "CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


def estimate_depth(
    image_path: str,
    out_path: str,
    repo_id: str = "onnx-community/depth-anything-v2-small",
    device: str = "auto",
):
    if not os.path.isfile(image_path):
        raise FileNotFoundError(f"Input image not found: {image_path}")

    bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
    if bgr is None or bgr.size == 0:
        raise ValueError(f"Failed to decode input image: {image_path}")
    orig_h, orig_w = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

    model_path = hf_hub_download(repo_id=repo_id, filename="onnx/model.onnx")
    providers = select_providers(device)
    sess = ort.InferenceSession(model_path, providers=providers)
    input_name = sess.get_inputs()[0].name

    # Depth Anything V2 standard 518x518 resize (multiples of 14) with ImageNet normalization
    inp_size = 518
    resized = cv2.resize(rgb, (inp_size, inp_size), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    norm = (resized - mean) / std
    tensor = np.transpose(norm, (2, 0, 1))[None, ...]  # (1, 3, 518, 518)

    pred = sess.run(None, {input_name: tensor})[0]
    depth = np.squeeze(pred).astype(np.float32)

    # Resize back to exact original resolution & normalize robustly [0..1] (1.0 = nearest, 0.0 = farthest)
    depth = cv2.resize(depth, (orig_w, orig_h), interpolation=cv2.INTER_CUBIC)
    d_min, d_max = float(np.percentile(depth, 0.5)), float(np.percentile(depth, 99.5))
    depth_norm = np.clip((depth - d_min) / max(1e-6, d_max - d_min), 0.0, 1.0)

    # Close 2-4px pinholes on thin foreground features (crowns, glasses, brushes) + edge-preserving bilateral smooth
    depth_u8 = (depth_norm * 255.0).astype(np.uint8)
    close_kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    depth_closed = cv2.morphologyEx(depth_u8, cv2.MORPH_CLOSE, close_kernel)
    depth_smooth = cv2.bilateralFilter(depth_closed, d=7, sigmaColor=24, sigmaSpace=24)

    abs_out = os.path.abspath(out_path)
    out_dir = os.path.dirname(abs_out)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    wrote = cv2.imwrite(abs_out, depth_smooth)
    if not wrote or not os.path.isfile(abs_out) or os.path.getsize(abs_out) == 0:
        raise IOError(f"Failed to write depth map image to disk: {abs_out}")

    # Re-read header/dimensions to verify non-corrupt output matching input dimensions
    verify_im = cv2.imread(abs_out, cv2.IMREAD_GRAYSCALE)
    if verify_im is None or verify_im.shape[:2] != (orig_h, orig_w):
        raise IOError(f"Depth map verification failed after write: {abs_out}")

    active_provider = sess.get_providers()[0]
    print(
        f"DEPTH_OK: {abs_out} ({orig_w}x{orig_h}, bytes={os.path.getsize(abs_out)}, "
        f"provider={active_provider}, range=[{d_min:.3f}, {d_max:.3f}])"
    )
    return abs_out


def main():
    p = argparse.ArgumentParser(description="Generate a local 8-bit depth map using Depth Anything V2 Small (ONNX).")
    p.add_argument("--image", required=True, help="Path to source RGB image")
    p.add_argument("--out", required=True, help="Output depth PNG path")
    p.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto", help="ONNX Runtime execution provider")
    args = p.parse_args()
    try:
        estimate_depth(args.image, args.out, device=args.device)
    except Exception as exc:
        print(f"DEPTH_ERROR: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
