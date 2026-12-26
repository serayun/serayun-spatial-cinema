---
name: serayun-spatial-cinema
description: >-
  SeraYun Lab's GPU WebGL2 3D spatial cinema pipeline (v2.2): turn a single flat
  image into a deterministic 60fps multi-angle 3D cinema film with 0 AI video
  generation credits. Supports 3 modes—(1) Local 2-Layer Anti-Stretch LDI 3D
  Depth-Mesh via Depth Anything V2 Small ONNX (0 Nano Banana calls; RGB-guided
  silhouette snap + cliff feathering + 8-ray lower-depth background inpainting),
  (2) Multi-Plane RGBA with 36x24 vertex wind-wave meshes, and (3) Hybrid 3D
  Depth-Mesh (Nano Banana inpainted background + RGBA alpha-masked 96,000-vertex
  3D relief mesh)—with 10 cinema camera rigs, Vogel-disk thin-lens rack focus,
  16:9 & 9:16 responsive HUD, native ending credits, pre-flight validation,
  silence-padded audio muxing, and post-render full-decode frame/audio verification.
---

# SeraYun Spatial Cinema (`serayun-spatial-cinema` v2.2)

Turn **one flat image** (`16:9`, `9:16`, or custom even resolution) into a deterministic **multi-angle 3D spatial cinema video** on a zero-dependency Node.js + Headless Chrome WebGL2 + FFmpeg pipeline—with **0 AI video generation credits** and no generative frame-to-frame identity morphing.

---

## Choose One of Three Operating Modes

| Mode | JSON Key | Cloud Image AI Needed? | Best Use Case |
| :--- | :--- | :--- | :--- |
| **1. Local 3D Depth-Mesh** | `depth_mesh` (`image` + `depth`) | **No** (Local ONNX after one-time ~99 MB weight download) | Fast 1-photo 3D terrain/interior parallax, axial push-in, Hitchcock Vertigo zooms |
| **2. Multi-Plane RGBA** | `planes[]` (3–5 PNGs) | **Yes** (Nano Banana RGBA separation + BG inpaint) | Portraits, meadows, and illustrations needing organic vertex wind-wave cloth/foliage |
| **3. Hybrid 3D Depth-Mesh** | `depth_mesh` (`bg_image` + `image` + `depth`) | **Yes** (Nano Banana BG inpaint + RGBA foreground) + **Local ONNX** | Steep cliffs, sloped ground contact, and wide pull-back reveals where feet must stay grounded to terrain without background rubber-sheet stretching |

---

## Mode Workflows

### Mode 1 — Pure Local 3D Depth-Mesh (No Nano Banana Required · Auto 2-Layer LDI Anti-Stretch in v2.2!)
1. Copy your source image to `<project_dir>/planes/source.jpg`.
2. Estimate an 8-bit smooth depth map locally with **Depth Anything V2 Small (ONNX)** (includes `5×5` morphological pinhole closing so thin crowns, glasses, and brushes stay unbroken):
   ```bash
   pip install onnxruntime opencv-python huggingface_hub
   python engine/estimate_depth.py --image "<project_dir>/planes/source.jpg" --out "<project_dir>/planes/depth_map.png"
   ```
   *(First run downloads `onnx-community/depth-anything-v2-small` ~99 MB into the local Hugging Face cache; subsequent runs work offline. Checks write integrity and exact dimensions before printing `DEPTH_OK`.)*
3. Configure `depth_mesh` in `<project_dir>/director_script.json` (see `examples/director_script_local_depth.example.json`). In `v2.2`, whenever `bg_image` is omitted, `stage.html` automatically runs **2-Layer RGB-Guided LDI Disocclusion** (Pass 1: 8-ray lower-depth background inpaint underlay; Pass 2: `320×300` RGB-snapped foreground relief with smooth per-pixel cliff feathering and comfort depth clamping on high-contrast character scenes; set `"single_sheet": true` or `"lock_z_range": true` only if you explicitly want legacy raw single-sheet behavior):
   ```json
   "depth_mesh": {
     "image": "source.jpg",
     "depth": "depth_map.png",
     "z_near": 1.60,
     "z_far": 7.50,
     "depth_gamma": 0.85,
     "overscan": 1.18,
     "dof_scale": 0.90,
     "max_blur": 8.0
   }
   ```

### Mode 2 — Multi-Plane RGBA (`36×24` Subdivided Wind-Wave Planes)
1. Decompose the source image into **3–5 pixel-aligned depth planes** in `<project_dir>/planes/` using Nano Banana (`image-generator`, max **3 concurrent** calls per batch, locking original framing & aspect ratio):
   - `plane_bg.png` (`opaque: true`): Far background with foreground elements removed and cleanly inpainted.
   - `plane_hero.png`, `plane_mid.png`, `plane_fg.png` (`opaque: false`): True 4-channel transparent RGBA PNGs (`100% transparent alpha background, no checkerboard, exact pixel alignment`).
2. Configure `planes[]` in `<project_dir>/director_script.json` (see `examples/director_script.example.json`). Supported `wind_mode` values: `"rooted"` (bottom-anchored grass/flowers), `"skirt"` (upper-body/face locked, lower garment billows), `"free"` (floating petals).

### Mode 3 — Hybrid 3D Depth-Mesh (Inpainted BG + RGBA `220×300` 3D Relief Mesh)
1. Use Nano Banana to generate:
   - `plane_bg.png`: Far background plate cleanly inpainted behind the foreground/cliff/subject.
   - `fg_unified_rgba.png`: Unified foreground (subject + ground/ledge they stand on together in a single transparent RGBA layer so feet remain attached to the ground mesh).
2. Run `estimate_depth.py` on the original full photo (or foreground), and edge-dilate the foreground depth slightly across the RGBA alpha boundary (`fg_depth_clean.png`) so silhouette edges never droop toward background depth.
3. Configure `depth_mesh` with `"bg_image": "plane_bg.png"` (see `examples/director_script_hybrid3d_9x16.example.json`). WebGL2 renders the inpainted far plane first, then composites the 66,000-vertex 3D relief mesh with `alpha < 0.02` fragment discard.

---

## 10 Built-In Cinema Camera Rigs (`shots[].rig`)

Every `shot.rig` is strictly validated before rendering (unknown rig names fail fast with an explicit error instead of silently falling back):

1. `dolly_pullback_reveal` — Starts tight on `(startTargetX, startTargetY, fovStart)` and pulls back to `(endTargetX, endTargetY, fovEnd)` for dramatic environment reveals.
2. `vertigo_dolly_zoom` — Hitchcock counter-zoom coupling `zStart → zEnd` push with inverse FOV expansion so subject framing holds while background distance surges.
3. `telephoto_closeup` — Intimate portrait glide (`fovStart`/`fovEnd` ~ `20–28`, `targetX`, `targetY`, `direction`) with Vogel-disk shallow bokeh.
4. `crane_reveal` — Low-to-high crane rise with rack-focus pull (`focusStart → focusEnd`).
5. `rail_slider` — Lateral left/right (`direction: 1 | -1`) parallax tracking shot.
6. `dolly_push_in` — Smooth axial forward dolly compressing depth layers.
7. `grand_onetake` — Unbroken 3-phase choreography (low crane rise → sweeping lateral arc → intimate push-in).
8. `figure8_dream` — Continuous Lissajous floating camera motion.
9. `handheld_35mm` — Subtle multi-frequency organic handheld breathing.
10. `orbit_arc` — Perspective orbit arc centered on `-heroZ`.

---

## CLI Validation, Preview, Rendering & Verification

```bash
# 1. Pre-flight check only (<100ms): validates JSON schema, all 10 rig names, even dimensions, asset files, and audio stream
node engine/render_cinema.mjs --script "<project_dir>/director_script.json" --audio "<bgm.wav>" --validate-only

# 2. Live 60fps interactive WebGL2 preview in Chrome
node engine/render_cinema.mjs --script "<project_dir>/director_script.json" --preview

# 3. Full parallel GPU render + verified audio mux + post-render full FFmpeg decode check
node engine/render_cinema.mjs --script "<project_dir>/director_script.json" --workers 3 --audio "<bgm.wav>"
```

### Reliability & Verification Guarantees (`v2.1`)
- **Pre-Flight Fail-Fast**: Missing `--audio` files, non-audio files, missing plane/depth PNGs, odd H.264 dimensions, or typo'd `rig` names abort immediately with exit code `1` before launching Chrome workers.
- **Non-Truncating Audio Mux (`apad` + `atrim`)**: Never uses `-shortest`. If `--audio` is shorter than the video, audio fades out smoothly at the end of the track and pads clean digital silence to match exact video length (`audio_padded_with_silence: true`). If longer, audio trims and fades out at `totalDuration`. Attached MJPEG cover streams in WAV/MP3 files are ignored via `-map 0:v:0 -map 1:a:0`.
- **Independent Post-Render Full Decode Check**: After muxing, `render_cinema.mjs` runs a full FFmpeg decode pass (`-f null -`) on the output MP4 and verifies `verified_frames === expected_frames`, `verified_width/height`, container duration within tolerance, and audio stream presence before reporting `"ok": true`.

---

## Physical Scope & Honest Engineering Limits
- **Single-Viewpoint Geometry**: A single 2D photo contains no true back-face information. Keep lateral camera excursion moderate (`intensity: 0.5–1.0`), and prefer **Mode 3 (Hybrid 3D)** over **Mode 1 (Local Depth)** whenever a foreground subject sits in front of a deep drop-off; otherwise continuous depth meshes will stretch across steep occlusion boundaries.
- **Static Scene Elements**: Wind-wave shaders animate foliage/cloth subtly and post-processing adds sun bloom and floating motes, but rigid-body motion (moving vehicles, breaking ocean waves, walking limbs) is out of scope.
