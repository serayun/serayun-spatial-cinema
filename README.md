# SeraYun Spatial Cinema `v2.1.0`

> **One Flat Photo → Deterministic 60fps Multi-Angle 3D Spatial Cinema**  
> **GPU WebGL2 Relief Depth-Mesh + Optional RGBA Multi-Plane Compositing · 0 AI Video Generation Credits**  
> 🎬 **16:9 Showcase (YouTube)**: https://youtu.be/k8LMDqIGp-8 · 📱 **9:16 Hybrid 3D Shorts**: https://youtube.com/shorts/CB6_Zn3CAdI

![Left: one still photo. Right: the same photo filmed by a 3D camera pulling back over the cliff](assets/demo.gif)

*Left: one still photo. Right: the same photo, filmed with a virtual 3D camera. No AI video model.*

**SeraYun Spatial Cinema** is an open-source, zero-npm-dependency GPU WebGL2 3D spatial cinema renderer and AI Agent Skill built by **SeraYun Atelier / SeraYun Lab**. Instead of sending a photo to a video-diffusion model (which consumes video credits and risks frame-to-frame facial or structural morphing), it reconstructs spatial geometry from a single photograph and films it with deterministic virtual 3D cameras.

---

### What's New in `v2.1.0` (Reliability & Verification Release)
- **Synchronized Agent Skill Spec (`SKILL.md` v2.1)**: Full agent documentation covering all **3 operating modes** (including Nano-Banana-free Pure Local ONNX mode), all **10 camera rigs**, and JSON schemas.
- **Pre-Flight Fail-Fast Validation (`--validate-only`)**: Upfront checks for JSON schema, valid camera rig names (no silent fallback on typos), asset file existence, even H.264 dimensions, and readable `--audio` streams before launching Chrome workers.
- **Non-Truncating Audio Muxing (`apad` + `atrim`)**: Removed `-shortest` truncation. Shorter BGM tracks fade out cleanly and pad digital silence to preserve 100% of rendered video frames; longer tracks trim and fade out smoothly at video end.
- **Independent Post-Render Full Decode Verification**: Runs a full FFmpeg decode pass (`-f null -`) on the final MP4 and verifies exact decoded frame count, resolution, duration, and audio stream presence before reporting `"ok": true`.
- **Verified Depth Write Guard (`estimate_depth.py`)**: Checks `cv2.imwrite` return status, non-zero file size, and re-decoded image dimensions before emitting `DEPTH_OK`.

---

## Three Operating Modes

| Mode | Requirements | Best For |
| :--- | :--- | :--- |
| **1. Local 3D Depth-Mesh** | Single photo + local `onnxruntime` (0 cloud APIs after one-time ~99 MB weight download) | Fast 1-photo 3D terrain/interior parallax, axial dolly-in, moderate Hitchcock Vertigo zooms |
| **2. Multi-Plane RGBA** | Nano Banana RGBA planes + WebGL2 | Portraits, meadows, and illustrations needing organic `36×24` vertex wind-wave cloth/foliage |
| **3. Hybrid 3D Depth-Mesh** | Nano Banana Inpainted BG + RGBA Foreground + Local Depth Map | Steep cliffs, sloped ground contact, and wide pull-back reveals where foreground contact stays grounded while inpainted backgrounds prevent rubber-sheet disocclusion stretching |

---

## 10 Cinema Camera Rigs (`shots[].rig`)

| Rig | Cinematic Effect |
| :--- | :--- |
| `dolly_pullback_reveal` | Tight telephoto portrait pulling back into a wide environment reveal |
| `vertigo_dolly_zoom` | Hitchcock counter-zoom holding subject scale while distant background surges |
| `telephoto_closeup` | Reframed 60–75mm portrait glide with 12-tap Vogel-disk shallow bokeh |
| `crane_reveal` | Low-angle crane rise with physical thin-lens rack-focus pull |
| `rail_slider` | Smooth lateral cinema slider showcasing multi-plane parallax |
| `dolly_push_in` | Axial forward push-in compressing background depth |
| `grand_onetake` | Unbroken 3-phase crane rise → lateral parallax arc → intimate push-in |
| `figure8_dream` | Continuous Lissajous floating camera |
| `handheld_35mm` | Organic multi-frequency 35mm cinema handheld breathing |
| `orbit_arc` | Perspective orbit arc around `-heroZ` |

---

## Quick Start

### 1. Generate Local 3D Depth Map (For Local Depth-Mesh or Hybrid 3D Modes)
```bash
pip install onnxruntime opencv-python huggingface_hub
python engine/estimate_depth.py --image photo.jpg --out project/planes/depth_map.png
```
*(Downloads `onnx-community/depth-anything-v2-small` ~99 MB once on first run into your local Hugging Face cache; runs offline thereafter.)*

### 2. Validate, Preview, or Render
```bash
# Pre-flight validation only (<100ms)
node engine/render_cinema.mjs --script project/director_script.json --audio soundtrack.wav --validate-only

# Live 60fps interactive browser preview
node engine/render_cinema.mjs --script project/director_script.json --preview

# Parallel GPU WebGL2 render + verified audio mux + post-render full decode QA
node engine/render_cinema.mjs --script project/director_script.json --workers 3 --audio soundtrack.wav
```

---

## Measured Benchmarks (Windows 11 · RTX 5080 · 3 Headless Chrome WebGL2 Workers)

| Workload | Resolution & Rate | Measured Wall Time | Effective Throughput |
| :--- | :--- | :--- | :--- |
| `estimate_depth.py` (`Depth Anything V2 Small ONNX`) | `3200×360` → full res (`CPUExecutionProvider`) | **2.31 s** | Single-pass local depth PNG |
| `render_cinema.mjs` (66k-vertex Depth-Mesh + full decode QA) | `1920×1080 @ 60fps` (300 frames / 5.0s) | **14.1 s** | **21.28 fps** (~85s per 1,800-frame / 30s film) |
| `render_cinema.mjs` (66k-vertex Depth-Mesh + full decode QA) | `3840×2160 (4K) @ 60fps` (120 frames / 2.0s) | **19.6 s** | **6.12 fps** |

*(Throughput includes Headless Chrome worker startup, CDP frame capture, H.264 `crf 16` segment encoding, lossless concatenation, and full post-render FFmpeg decode verification.)*

---

## Physical Scope & Honest Engineering Limits
- **Deterministic Projection vs. AI Video Diffusion**: Because pixels are projected mathematically from the input photo/planes rather than hallucinated frame-by-frame, facial identity and architectural lines do not morph over time (`0 AI Video Credits`).
- **Single-Viewpoint Occlusion Limits**: A single 2D photograph contains no hidden back-face geometry. Large lateral camera swings on a single continuous depth mesh (`Mode 1`) will stretch pixels across steep depth discontinuities; keep lateral `intensity` moderate (`0.5–1.0`), or use **Mode 3 (`Hybrid 3D Depth-Mesh`)** with an inpainted background plate and edge-dilated RGBA foreground mask to suppress edge stretching and ground-contact drift.
- **Scene Dynamics**: Vertex wind-wave shaders animate foliage/garments subtly and post-processing adds atmospheric bloom and floating dust motes, but rigid-body object motion (driving vehicles, breaking ocean surf, walking characters) requires separate simulation.

---

## Multi-Plane Showcase (`16:9` Meadow)
![SeraYun Spatial Cinema Meadow Showcase](assets/showcase_preview.png)

---

## Credits & License
- **Concept**: Yun
- **Engine & Direction**: Genie (`Gemini 4 Neon`) · **SeraYun Atelier / SeraYun Lab**
- **QA & Verification Audit (`v2.1`)**: Sera · **SeraYun Lab**
- **RGBA Depth-Plane Decomposition**: Nano Banana
- **Local Depth Estimation**: Depth Anything V2 Small (ONNX)
- **License**: [MIT](LICENSE)
