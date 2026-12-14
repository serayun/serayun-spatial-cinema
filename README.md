# SeraYun Spatial Cinema

> **One Flat Photo → 60fps Multi-Angle 3D Spatial Cinema**  
> **Nano Banana RGBA Depth Planes + Original GPU WebGL2 3D Engine · 0 AI Video Credits · 0 Morphing**  
> 🎬 **Watch the 60fps Official Showcase on YouTube**: https://youtu.be/k8LMDqIGp-8

![SeraYun Spatial Cinema Showcase](assets/showcase_preview.png)

**SeraYun Spatial Cinema** is a lightweight, zero-dependency, GPU-accelerated 3D spatial cinema engine and Agent Skill built by **SeraYun Atelier / SeraYun Lab**.

Instead of spending expensive AI video generation credits (or suffering from face morphing and rigid CPU 2D image warping), it combines **Nano Banana** for pixel-locked RGBA depth-plane decomposition with a custom **WebGL2 GPU 3D Shader Engine** to render 1080p 60fps multi-angle cinema films in ~60 seconds.

---

## Key Features

- **Nano Banana → True 3D Depth Planes**: Split any single flat artwork or photograph into 3–5 pixel-locked layers (opaque inpainted background + transparent 4-channel RGBA midground, hero, and foreground planes).
- **Subdivided 36×24 Vertex Wind-Wave Mesh**: Organic breeze simulation per plane — `rooted` (swaying grass & wildflowers), `skirt` (face-locked lower-dress billow), and `free` (floating petals & particles).
- **Physical Thin-Lens Rack Focus (DoF)**: Real-time 12-tap Vogel-Disk bokeh blur per plane driven by `|plane.z - camera.focusZ|`.
- **9 Built-In Cinema Camera Rigs**:
  | Rig | Cinematic Effect |
  | :--- | :--- |
  | `crane_reveal` | Low-angle rise through foreground flora with rack-focus pull |
  | `telephoto_closeup` | Reframed 60–75mm portrait close-up with creamy shallow bokeh |
  | `rail_slider` | Smooth lateral cinema slider showcasing deep multi-plane parallax |
  | `dolly_push_in` | Majestic IMAX forward push-in compressing background depth |
  | `vertigo_dolly_zoom` | Hitchcock counter-zoom locking hero size while distant horizon surges |
  | `grand_onetake` | Unbroken 30s sweeping crane → parallax arc → intimate push-in |
  | `figure8_dream` | Continuous ethereal Lissajous floating camera |
  | `handheld_35mm` | Organic micro-breathing 35mm cinema handheld |
  | `orbit_arc` | Dramatic perspective arc around the hero plane |
- **Built-In Tech Showcase HUD & Native Ending Credits**: Toggle live lens telemetry (`mm`, `Focus Z`, `Rig`, `Timecode`) and minimalist A24-style ending credits directly from `director_script.json`.
- **Zero Python/CUDA Dependency Hell**: Runs on **Node.js 20+**, **Google Chrome (WebGL2)**, and **FFmpeg** across Windows, macOS, and Linux — with 3 parallel GPU workers (~9× faster than CPU warping) and an instant `--preview` live 60fps browser mode.

---

## Pipeline Overview

### Stage 1: Extract RGBA Depth Planes with Nano Banana
Use **Nano Banana** (Gemini Nano Banana 3 / Antigravity `image-generator`) with your source image as reference:

1. **`plane_bg.png`** (Opaque Background): Remove hero, midground petals, and foreground framing elements; seamlessly inpaint the background behind them.
2. **`plane_hero.png`**, **`plane_petals.png`**, **`plane_fg.png`** (4-Channel RGBA PNGs): Extract each depth plane using pixel-locked transparency prompts:
   ```text
   Using <source_image> as the exact reference image, extract ONLY <target plane>.
   Output a PNG with a 100% true transparent alpha background (no solid color fill,
   no white background, no black background, no checkerboard pattern).
   Preserve exact original framing, perspective, lighting, and exact pixel coordinates—
   do not crop, zoom, pan, add borders, or shift any element.
   ```

### Stage 2: Direct & Render at 60fps on GPU WebGL2

Place your extracted planes in `<project_dir>/planes/` and create `<project_dir>/director_script.json` (see [`examples/director_script.example.json`](examples/director_script.example.json)).

**Live 60fps interactive preview in Chrome:**
```bash
node engine/render_cinema.mjs --script examples/director_script.example.json --preview
```

**Render 1080p 60fps MP4 with 3 parallel GPU workers (and optional BGM):**
```bash
node engine/render_cinema.mjs \
  --script path/to/director_script.json \
  --workers 3 \
  --audio path/to/soundtrack.wav
```

---

## Requirements

- **Node.js 20+** (uses built-in `http`, `fetch`, `WebSocket` — zero `npm install` required)
- **Google Chrome / Chromium** (with WebGL2 GPU support)
- **FFmpeg** on `PATH` (or set `FFMPEG_PATH`)

---

## Credits & License

- **Concept**: Yun
- **Engine & Direction**: Genie (`Gemini 4 Neon`) · **SeraYun Atelier / SeraYun Lab**
- **RGBA Depth-Plane Decomposition**: Nano Banana
- **License**: [MIT](LICENSE)
