---
name: serayun-spatial-cinema
description: >-
  SeraYun Lab's 100% original 2-stage 3D spatial cinema pipeline: (Stage 1)
  decompose a single flat image into pixel-locked RGBA depth planes using Nano
  Banana, then (Stage 2) render a 60fps multi-angle 3D cinema film on a custom
  WebGL2 GPU shader engine with subdivided vertex wind-wave meshes, physical
  Vogel-disk thin-lens rack-focus bokeh, atmospheric light bloom, 35mm filmic
  grading, 9 cinema camera rigs, optional technical showcase HUD, native ending
  credits, and BGM audio muxing—with zero AI video generation credits.
---

# SeraYun Spatial Cinema (`serayun-spatial-cinema`)

Turn **one flat image** into a deterministic, zero-morphing **60fps multi-angle 3D spatial cinema film** using **Nano Banana** (for pixel-locked RGBA depth-plane extraction) + **SeraYun's original GPU WebGL2 3D Engine** (for real-time camera rigs, wind-wave meshes, and physical rack focus).

## Two-Stage Pipeline

### Stage 1 — Nano Banana RGBA Depth-Plane Decomposition
Analyze the flat source image (`16:9` or `9:16`) and split it into **3–5 distinct depth planes** using **Nano Banana** (Antigravity `image-generator` or Gemini Nano Banana 3):

1. **`plane_bg.png` (Far Opaque Background Plate)**: Keep only the sky, horizon, mountains, or distant environment. Seamlessly remove and inpaint behind all midground/hero/foreground elements.
2. **`plane_hero.png`, `plane_mid.png`, `plane_fg.png` (Native 4-Channel RGBA PNGs)**: Extract each spatial plane strictly onto a transparent alpha background.

**Prompting Rules (Critical for Zero Alignment Drift):**
- Run at most **3 concurrent** `image-generator` calls per batch.
- Always pass the exact original source image as reference and lock the aspect ratio.
- Include in every RGBA extraction prompt:
  > `Output a PNG with a 100% true transparent alpha background (no solid color fill, no white background, no black background, no checkerboard pattern). Preserve exact original framing, perspective, lighting, and exact pixel coordinates—do not crop, zoom, pan, add borders, or shift any element.`

### Stage 2 — GPU WebGL2 3D Spatial Cinema Engine (`0 AI Video Credits`)
Place the extracted planes into `<project_dir>/planes/`, write `<project_dir>/director_script.json`, and render at 60fps using parallel Headless Chrome WebGL2 workers + Node.js + FFmpeg:

```bash
node engine/render_cinema.mjs --script "<project_dir>/director_script.json" --workers 3 --audio "<bgm.wav>"
```

**Included Cinema Features:**
- **9 Original Camera Rigs**: `crane_reveal`, `telephoto_closeup`, `rail_slider`, `dolly_push_in`, `vertigo_dolly_zoom`, `grand_onetake`, `figure8_dream`, `handheld_35mm`, `orbit_arc`.
- **Subdivided 36×24 Vertex Wind-Wave Mesh**: Supports `wind_mode: "rooted"` (wildflowers/grass), `"skirt"` (face-locked lower silk dress billow), and `"free"` (floating petals).
- **Physical Thin-Lens Rack Focus (DoF)**: Real-time 12-tap Vogel-disk bokeh driven by `|plane.z - camera.focusZ|`.
- **Built-In Promotional Showcase HUD & Native Ending Credits**: Toggle `hud.enabled` and `credits.enabled` in `director_script.json`.
- **Live 60fps Browser Preview**: Add `--preview` to inspect your camera choreography live in Chrome before encoding.
