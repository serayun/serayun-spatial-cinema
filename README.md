# SeraYun Spatial Cinema `v2.0`

> **One Flat Photo → 60fps Multi-Angle 3D Spatial Cinema**  
> **v2.0 Hybrid 3D Depth-Mesh (Nano Banana Inpaint BG + Local Depth Anything V2 ONNX 3D Relief Mesh) · 0 AI Video Credits · 0 Morphing · 0 Floating**  
> 🎬 **16:9 Official Showcase (YouTube)**: https://youtu.be/k8LMDqIGp-8

![SeraYun Spatial Cinema v2 Hybrid 3D Cliff Vertigo](assets/hybrid3d_cliff_preview.png)

**SeraYun Spatial Cinema** is a lightweight, GPU-accelerated 3D spatial cinema engine and Agent Skill built by **SeraYun Atelier / SeraYun Lab**.

### What's New in `v2.0`
- **Hybrid 3D Depth-Mesh Mode (`Zero Floating · Zero Stretching`)**: Combines a **Nano Banana** cleanly inpainted background plate with a **66,000-vertex (`220×300`) WebGL2 3D Relief Depth-Mesh** driven by local **Depth Anything V2 Small (ONNX)** (`engine/estimate_depth.py`) and edge-dilated RGBA alpha masking. Feet stay permanently grounded to sloped terrain while close-up hair/shoulder silhouettes remain razor-sharp!
- **Pure Local 3D Depth Mode (`Zero Cloud APIs`)**: Drop any single photo into `estimate_depth.py` (~2 seconds locally via `onnxruntime`) and render continuous 3D geometry with zero external API calls.
- **Native 9:16 Vertical Reels / Shorts HUD & Credits**: Automatic safe-zone responsive HUD layout when `height > width` (`1080×1920`).
- **10 Built-In Cinema Camera Rigs**: Added `dolly_pullback_reveal` (tight serene telephoto portrait → dizzying wide cliff/environment plot-twist reveal!).

---

## Three Operating Modes

| Mode | Requirements | Best For |
| :--- | :--- | :--- |
| **1. Multi-Plane RGBA (`v1`)** | Nano Banana RGBA planes + WebGL2 | Portraits, meadows, illustrations with organic vertex wind-wave cloth/foliage |
| **2. Local 3D Depth-Mesh (`v2`)** | Single photo + local `onnxruntime` (0 APIs) | Instant 1-photo 3D sculpted terrain, axial dolly-in & Vertigo zooms |
| **3. Hybrid 3D Depth-Mesh (`v2`)** | Nano Banana Inpainted BG + Local Depth Map | **Highest cinema quality** — dramatic cliffs, steep slopes, tight close-ups + wide pull-backs with zero floating and zero occlusion stretching |

---

## 10 Cinema Camera Rigs

| Rig | Cinematic Effect |
| :--- | :--- |
| `dolly_pullback_reveal` | Tight serene telephoto portrait pulling back into a dizzying wide reveal |
| `vertigo_dolly_zoom` | Hitchcock counter-zoom locking hero size while distant horizon/abyss surges |
| `telephoto_closeup` | Reframed 60–75mm portrait close-up with Vogel-Disk shallow bokeh |
| `crane_reveal` | Low-angle rise through foreground flora with physical rack-focus pull |
| `rail_slider` | Smooth lateral cinema slider showcasing deep multi-plane parallax |
| `dolly_push_in` | Majestic IMAX forward push-in compressing background depth |
| `grand_onetake` | Unbroken 30s sweeping crane → parallax arc → intimate push-in |
| `figure8_dream` | Continuous ethereal Lissajous floating camera |
| `handheld_35mm` | Organic micro-breathing 35mm cinema handheld |
| `orbit_arc` | Dramatic perspective arc around the hero plane |

---

## Quick Start

### 1. Generate Local 3D Depth Map (Optional — for `v2` Depth / Hybrid Modes)
```bash
pip install onnxruntime opencv-python huggingface_hub
python engine/estimate_depth.py --image photo.jpg --out project/planes/depth_map.png
```

### 2. Live 60fps Preview or Parallel GPU Render
```bash
# Live 60fps interactive browser preview
node engine/render_cinema.mjs --script project/director_script.json --preview

# Render 60fps MP4 across 3 parallel GPU WebGL2 workers (~65s for 1,800 frames)
node engine/render_cinema.mjs --script project/director_script.json --workers 3 --audio soundtrack.wav
```

---

## Multi-Plane Showcase (`v1` 16:9 Meadow)
![SeraYun Spatial Cinema v1 Meadow Showcase](assets/showcase_preview.png)

---

## Credits & License
- **Concept**: Yun
- **Engine & Direction**: Genie (`Gemini 4 Neon`) · **SeraYun Atelier / SeraYun Lab**
- **RGBA Depth-Plane Decomposition**: Nano Banana
- **Local Depth Estimation**: Depth Anything V2 Small (ONNX)
- **License**: [MIT](LICENSE)
