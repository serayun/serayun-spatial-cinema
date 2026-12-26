// SeraYun Spatial Cinema v2.2 — Parallel GPU WebGL2 Director Renderer
// Zero external npm dependencies (uses Node.js built-in http, WebSocket, fetch, child_process)
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STAGE_HTML = path.join(__dirname, 'stage.html');

export const VALID_RIGS = Object.freeze([
  'crane_reveal',
  'telephoto_closeup',
  'rail_slider',
  'dolly_push_in',
  'vertigo_dolly_zoom',
  'dolly_pullback_reveal',
  'grand_onetake',
  'figure8_dream',
  'handheld_35mm',
  'orbit_arc'
]);

export function parseArgs(argv) {
  const args = { workers: 3, preview: false, validateOnly: false, audio: null, hasAudioFlag: false, script: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--script') args.script = argv[++i];
    else if (a === '--workers') args.workers = Math.max(1, parseInt(argv[++i], 10) || 3);
    else if (a === '--audio') {
      args.hasAudioFlag = true;
      args.audio = argv[++i] ?? '';
    }
    else if (a === '--preview') args.preview = true;
    else if (a === '--validate-only') args.validateOnly = true;
    else throw new Error(`Unknown CLI argument: "${a}"`);
  }
  if (!args.script) {
    throw new Error('Usage: node render_cinema.mjs --script <director_script.json> [--workers 3] [--audio bgm.wav] [--preview] [--validate-only]');
  }
  return args;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH environment variable.');
}

export function findFFmpeg() {
  const candidates = [
    process.env.FFMPEG_PATH,
    'ffmpeg'
  ].filter(Boolean);
  for (const c of candidates) {
    if (c === 'ffmpeg') {
      const r = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
      if (r.status === 0) return 'ffmpeg';
    } else if (fs.existsSync(c)) {
      return c;
    }
  }
  throw new Error('FFmpeg not found. Install ffmpeg or set FFMPEG_PATH.');
}

function parseHMS(hmsStr) {
  const m = /^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(hmsStr.trim());
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

export function probeAudioInput(ffmpegPath, audioPath) {
  if (!fs.existsSync(audioPath)) {
    throw new Error(`Audio file not found: ${audioPath}`);
  }
  const st = fs.statSync(audioPath);
  if (!st.isFile() || st.size === 0) {
    throw new Error(`Audio path is empty or not a regular file: ${audioPath}`);
  }
  const res = spawnSync(ffmpegPath, ['-hide_banner', '-i', audioPath], { encoding: 'utf-8' });
  const info = `${res.stdout || ''}\n${res.stderr || ''}`;
  if (!/Stream #\d+:\d+.*Audio:/i.test(info)) {
    throw new Error(`File does not contain a readable audio stream: ${audioPath}`);
  }
  const durMatch = /Duration:\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)/i.exec(info);
  const durationSec = durMatch ? parseHMS(durMatch[1]) : null;
  return { audioPath, sizeBytes: st.size, durationSec };
}

export function validateDirectorScript(cfg, projectDir, { checkFiles = true } = {}) {
  if (!cfg || typeof cfg !== 'object') {
    throw new Error('director_script.json must be a JSON object.');
  }

  const width = cfg.output?.width ?? 1920;
  const height = cfg.output?.height ?? 1080;
  const fps = cfg.output?.fps ?? 60;

  if (!Number.isInteger(width) || width < 64 || width > 7680 || width % 2 !== 0) {
    throw new Error(`Invalid output.width (${width}): must be an even integer between 64 and 7680 (required for H.264 yuv420p).`);
  }
  if (!Number.isInteger(height) || height < 64 || height > 7680 || height % 2 !== 0) {
    throw new Error(`Invalid output.height (${height}): must be an even integer between 64 and 7680 (required for H.264 yuv420p).`);
  }
  if (typeof fps !== 'number' || !Number.isFinite(fps) || fps < 1 || fps > 240) {
    throw new Error(`Invalid output.fps (${fps}): must be a finite number between 1 and 240.`);
  }

  const planesDir = path.join(projectDir, 'planes');
  const requirePlaneFile = (relName, fieldLabel) => {
    if (!relName || typeof relName !== 'string') {
      throw new Error(`Missing filename string for ${fieldLabel}.`);
    }
    if (checkFiles) {
      const full = path.join(planesDir, path.basename(relName));
      if (!fs.existsSync(full) || !fs.statSync(full).isFile() || fs.statSync(full).size === 0) {
        throw new Error(`Missing or empty asset for ${fieldLabel}: expected ${full}`);
      }
    }
  };

  let mode = null;
  if (cfg.depth_mesh && typeof cfg.depth_mesh === 'object') {
    mode = cfg.depth_mesh.bg_image ? 'hybrid_depth_mesh' : 'local_depth_mesh';
    requirePlaneFile(cfg.depth_mesh.image, 'depth_mesh.image');
    requirePlaneFile(cfg.depth_mesh.depth, 'depth_mesh.depth');
    if (cfg.depth_mesh.bg_image) {
      requirePlaneFile(cfg.depth_mesh.bg_image, 'depth_mesh.bg_image');
    }
    const zNear = cfg.depth_mesh.z_near ?? 1.55;
    const zFar = cfg.depth_mesh.z_far ?? 7.80;
    if (typeof zNear !== 'number' || typeof zFar !== 'number' || zNear <= 0.05 || zFar <= zNear) {
      throw new Error(`Invalid depth_mesh z range (z_near=${zNear}, z_far=${zFar}): require 0.05 < z_near < z_far.`);
    }
  } else if (Array.isArray(cfg.planes) && cfg.planes.length > 0) {
    mode = 'multi_plane_rgba';
    cfg.planes.forEach((p, idx) => {
      requirePlaneFile(p.file, `planes[${idx}].file`);
      if (typeof p.z !== 'number' || !Number.isFinite(p.z) || p.z <= 0.05) {
        throw new Error(`Invalid planes[${idx}].z (${p.z}): must be a number > 0.05.`);
      }
      if (p.wind_mode !== undefined && !['rooted', 'skirt', 'free'].includes(p.wind_mode)) {
        throw new Error(`Invalid planes[${idx}].wind_mode ("${p.wind_mode}"): must be "rooted", "skirt", or "free".`);
      }
    });
  } else {
    throw new Error('Scene configuration missing: define either "depth_mesh" or a non-empty "planes" array.');
  }

  if (!Array.isArray(cfg.shots) || cfg.shots.length === 0) {
    throw new Error('director_script.json must contain a non-empty "shots" array.');
  }

  cfg.shots.forEach((s, idx) => {
    if (!s || typeof s !== 'object') {
      throw new Error(`shots[${idx}] must be an object.`);
    }
    if (!s.rig || !VALID_RIGS.includes(s.rig)) {
      throw new Error(
        `Invalid camera rig "${s.rig}" at shots[${idx}]. Valid rigs (${VALID_RIGS.length}): ${VALID_RIGS.join(', ')}`
      );
    }
    if (typeof s.duration !== 'number' || !Number.isFinite(s.duration) || s.duration <= 0) {
      throw new Error(`Invalid duration (${s.duration}) at shots[${idx}]: must be > 0.`);
    }
  });

  const credDur = (cfg.credits && cfg.credits.enabled) ? (cfg.credits.duration ?? 5.0) : 0;
  if (credDur < 0 || !Number.isFinite(credDur)) {
    throw new Error(`Invalid credits.duration (${credDur}).`);
  }

  const totalDuration = cfg.shots.reduce((acc, s) => acc + s.duration, 0) + credDur;
  const totalFrames = Math.round(totalDuration * fps);
  if (totalFrames < 1) {
    throw new Error(`Computed totalFrames (${totalFrames}) must be >= 1.`);
  }

  return { mode, width, height, fps, credDur, totalDuration, totalFrames };
}

export function muxAudioTrack({ ffmpegPath, videoOnly, audioPath, srcAudioDurationSec, totalDuration, finalOut }) {
  // Never use -shortest (which truncates video if BGM is shorter than video).
  // Instead: fade in cleanly, fade out smoothly near the end of whichever ends first (source BGM or video),
  // pad digital silence via `apad` if BGM is shorter, and lock exact duration with `atrim=0:${durStr}`.
  const durStr = totalDuration.toFixed(4);
  const fadeInDur = Math.min(1.2, totalDuration * 0.35);
  const effectiveAudioEnd = (srcAudioDurationSec && srcAudioDurationSec > 0 && srcAudioDurationSec < totalDuration)
    ? srcAudioDurationSec
    : totalDuration;
  const fadeOutDur = Math.min(2.4, effectiveAudioEnd * 0.45);
  const fadeOutStart = Math.max(0, effectiveAudioEnd - fadeOutDur);

  const afChain = [
    'aresample=48000',
    `afade=t=in:st=0:d=${fadeInDur.toFixed(3)}`,
    `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDur.toFixed(3)}`,
    'apad',
    `atrim=0:${durStr}`,
    'asetpts=PTS-STARTPTS'
  ].join(',');

  const mRes = spawnSync(ffmpegPath, [
    '-y', '-loglevel', 'error',
    '-i', videoOnly,
    '-i', audioPath,
    '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-af', afChain,
    '-movflags', '+faststart',
    finalOut
  ], { encoding: 'utf-8' });

  if (mRes.status !== 0) {
    throw new Error(`Audio mux failed: ${mRes.stderr}`);
  }

  const paddedWithSilence = Boolean(srcAudioDurationSec && srcAudioDurationSec + 0.05 < totalDuration);
  return { paddedWithSilence };
}

export function verifyOutputMedia({ ffmpegPath, finalOut, expectedWidth, expectedHeight, expectedFps, expectedFrames, expectedDuration, expectAudio }) {
  if (!fs.existsSync(finalOut) || fs.statSync(finalOut).size === 0) {
    throw new Error(`Verification failed: output MP4 missing or empty (${finalOut})`);
  }

  // Full packet & frame decode pass via FFmpeg (-f null -) — requires only ffmpeg binary (no separate ffprobe needed)
  // and simultaneously proves zero bitstream corruption + exact decoded frame count!
  const dec = spawnSync(ffmpegPath, [
    '-hide_banner',
    '-i', finalOut,
    '-f', 'null', '-'
  ], { encoding: 'utf-8' });

  const log = `${dec.stdout || ''}\n${dec.stderr || ''}`;
  if (dec.status !== 0) {
    throw new Error(`Verification failed: full FFmpeg decode returned non-zero status (${dec.status}).\n${log}`);
  }

  const durMatch = /Duration:\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)/i.exec(log);
  const actualDuration = durMatch ? parseHMS(durMatch[1]) : null;

  const vidStreamMatch = /Stream #\d+:\d+.*Video:.*?\b(\d{2,5})x(\d{2,5})\b/i.exec(log);
  const actualWidth = vidStreamMatch ? Number(vidStreamMatch[1]) : null;
  const actualHeight = vidStreamMatch ? Number(vidStreamMatch[2]) : null;

  const hasAudioStream = /Stream #\d+:\d+.*Audio:/i.test(log);

  // Extract final decoded frame count from FFmpeg's progress output ("frame=  360")
  const frameMatches = [...log.matchAll(/frame=\s*(\d+)/g)];
  const decodedFrames = frameMatches.length > 0 ? Number(frameMatches[frameMatches.length - 1][1]) : null;

  if (actualWidth !== expectedWidth || actualHeight !== expectedHeight) {
    throw new Error(`Verification failed: resolution ${actualWidth}x${actualHeight} !== expected ${expectedWidth}x${expectedHeight}`);
  }
  if (decodedFrames !== expectedFrames) {
    throw new Error(`Verification failed: decoded frame count (${decodedFrames}) !== expected frames (${expectedFrames})`);
  }
  const durTol = Math.max(0.08, 2.0 / expectedFps);
  if (actualDuration === null || Math.abs(actualDuration - expectedDuration) > durTol) {
    throw new Error(`Verification failed: container duration (${actualDuration}s) differs from expected (${expectedDuration}s) beyond tolerance (${durTol.toFixed(3)}s)`);
  }
  if (expectAudio && !hasAudioStream) {
    throw new Error('Verification failed: --audio was requested, but output MP4 has no audio stream.');
  }
  if (!expectAudio && hasAudioStream) {
    throw new Error('Verification failed: unexpected audio stream present when no --audio was specified.');
  }

  return {
    verified_decode_ok: true,
    verified_width: actualWidth,
    verified_height: actualHeight,
    verified_frames: decodedFrames,
    verified_duration_sec: Number(actualDuration.toFixed(3)),
    verified_has_audio: hasAudioStream
  };
}

function startAssetServer(projectDir, scriptPath) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp'
  };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = null;
      if (urlPath === '/' || urlPath === '/stage.html') filePath = STAGE_HTML;
      else if (urlPath === '/director_script.json') filePath = scriptPath;
      else if (urlPath.startsWith('/planes/')) {
        const rel = path.basename(decodeURIComponent(urlPath.slice('/planes/'.length)));
        filePath = path.join(projectDir, 'planes', rel);
      }
      if (!filePath || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

async function runWorker({ workerId, port, basePort, chromePath, ffmpegPath, width, height, fps, startFrame, endFrame, segOut }) {
  const dbgPort = basePort + workerId;
  const profDir = fs.mkdtempSync(path.join(os.tmpdir(), `syc_w${workerId}_`));
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--no-first-run',
    '--disable-extensions',
    '--disable-background-timer-throttling',
    '--use-gl=angle',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    `--user-data-dir=${profDir}`,
    `--remote-debugging-port=${dbgPort}`,
    `--window-size=${width},${height}`,
    `http://127.0.0.1:${port}/stage.html`
  ], { stdio: 'ignore' });

  let ws = null;
  let ff = null;
  try {
    let page = null;
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 150));
      try {
        const tabs = await (await fetch(`http://127.0.0.1:${dbgPort}/json`)).json();
        page = tabs.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) break;
      } catch {}
    }
    if (!page) throw new Error(`Worker ${workerId}: Chrome CDP failed to start`);

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    let msgId = 1;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const { res, rej } = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message));
        else res(m.result);
      }
    });
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = msgId++;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });

    await send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: false
    });

    // Wait for WebGL2 textures & script to finish loading (up to 30s for high-res plates)
    let stageReady = false;
    for (let i = 0; i < 300; i++) {
      const r = await send('Runtime.evaluate', {
        expression: 'window.__CINEMA_ERROR__ ? ("ERR:" + window.__CINEMA_ERROR__) : (window.__CINEMA_READY__ ? "OK" : "WAIT")',
        returnByValue: true
      });
      const v = r.result.value;
      if (v === 'OK') {
        stageReady = true;
        break;
      }
      if (typeof v === 'string' && v.startsWith('ERR:')) throw new Error(v);
      await new Promise(res => setTimeout(res, 100));
    }
    if (!stageReady) {
      throw new Error(`Worker ${workerId}: Timed out waiting for WebGL2 stage initialization`);
    }

    // Spawn FFmpeg segment encoder receiving MJPEG frames over stdin
    ff = spawn(ffmpegPath, [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-r', String(fps),
      '-i', 'pipe:0',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-crf', '16',
      '-preset', 'medium',
      segOut
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffErr = '';
    ff.stderr.on('data', d => { ffErr += d.toString(); });

    const totalSlice = endFrame - startFrame;
    for (let f = startFrame; f < endFrame; f++) {
      const tSec = f / fps;
      const evalRes = await send('Runtime.evaluate', {
        expression: `window.renderAtTime(${tSec.toFixed(6)});`,
        returnByValue: true
      });
      if (evalRes.exceptionDetails) {
        throw new Error(`Worker ${workerId} renderAtTime exception: ${evalRes.exceptionDetails.text}`);
      }
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 96 });
      const buf = Buffer.from(shot.data, 'base64');
      if (!ff.stdin.write(buf)) {
        await new Promise(r => ff.stdin.once('drain', r));
      }
      if ((f - startFrame + 1) % 120 === 0 || f === endFrame - 1) {
        const pct = (((f - startFrame + 1) / totalSlice) * 100).toFixed(0);
        console.log(`[Worker ${workerId}] ${f - startFrame + 1}/${totalSlice} (${pct}%)`);
      }
    }

    ff.stdin.end();
    const exitCode = await new Promise(res => ff.on('close', res));
    if (exitCode !== 0) throw new Error(`FFmpeg worker ${workerId} failed (${exitCode}): ${ffErr}`);
  } finally {
    if (ws) try { ws.close(); } catch {}
    try { chrome.kill(); } catch {}
    await new Promise(r => setTimeout(r, 250));
    try { fs.rmSync(profDir, { recursive: true, force: true }); } catch {}
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const scriptPath = path.resolve(args.script);
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Director script not found: ${scriptPath}`);
  }
  const projectDir = path.dirname(scriptPath);
  const cfg = JSON.parse(fs.readFileSync(scriptPath, 'utf-8'));

  // 1. Pre-flight validation of schema, 10 camera rigs, and plane/depth assets
  const meta = validateDirectorScript(cfg, projectDir, { checkFiles: true });
  const { mode, width, height, fps, totalDuration, totalFrames } = meta;
  const outName = cfg.output?.filename || 'spatial_cinema_60fps.mp4';

  // 2. Pre-flight validation of optional --audio (fail immediately BEFORE rendering if missing/invalid!)
  let audioMeta = null;
  let ffmpegPath = null;
  if (args.hasAudioFlag) {
    if (!args.audio || !args.audio.trim()) {
      throw new Error('--audio flag requires a valid audio file path.');
    }
    ffmpegPath = findFFmpeg();
    audioMeta = probeAudioInput(ffmpegPath, path.resolve(args.audio));
  }

  if (args.validateOnly) {
    console.log(JSON.stringify({
      ok: true,
      validated: true,
      mode,
      width,
      height,
      fps,
      expected_duration_sec: totalDuration,
      expected_frames: totalFrames,
      audio_checked: audioMeta ? audioMeta.audioPath : null,
      audio_duration_sec: audioMeta ? audioMeta.durationSec : null
    }, null, 2));
    return;
  }

  const { server, port } = await startAssetServer(projectDir, scriptPath);

  if (args.preview) {
    console.log(`Live 60fps WebGL2 Preview: http://127.0.0.1:${port}/stage.html?live=1`);
    return;
  }

  const chromePath = findChrome();
  if (!ffmpegPath) ffmpegPath = findFFmpeg();
  const finalDir = path.join(projectDir, 'final');
  const qaDir = path.join(projectDir, 'qa');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syc_segs_'));
  fs.mkdirSync(finalDir, { recursive: true });
  fs.mkdirSync(qaDir, { recursive: true });

  const tStart = Date.now();
  console.log(`SeraYun Spatial Cinema v2.2 [${mode}]: ${width}x${height} @ ${fps}fps | ${totalDuration}s (${totalFrames} frames) | ${args.workers} GPU workers`);

  try {
    const workers = Math.min(args.workers, totalFrames);
    const slice = Math.ceil(totalFrames / workers);
    const segPaths = [];
    const jobs = [];
    const baseDbgPort = 9420 + Math.floor(Math.random() * 200);

    for (let w = 0; w < workers; w++) {
      const startFrame = w * slice;
      const endFrame = Math.min(totalFrames, startFrame + slice);
      if (startFrame >= endFrame) break;
      const segOut = path.join(tmpDir, `seg_${w}.mp4`);
      segPaths.push(segOut);
      jobs.push(runWorker({
        workerId: w, port, basePort: baseDbgPort,
        chromePath, ffmpegPath, width, height, fps,
        startFrame, endFrame, segOut
      }));
    }

    await Promise.all(jobs);

    // Concatenate segments losslessly
    const listFile = path.join(tmpDir, 'concat.txt');
    fs.writeFileSync(listFile, segPaths.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
    const videoOnly = path.join(tmpDir, 'video_only.mp4');
    const cRes = spawnSync(ffmpegPath, [
      '-y', '-loglevel', 'error',
      '-f', 'concat', '-safe', '0', '-i', listFile,
      '-c', 'copy', '-movflags', '+faststart',
      videoOnly
    ], { encoding: 'utf-8' });
    if (cRes.status !== 0) throw new Error(`Concat failed: ${cRes.stderr}`);

    const finalOut = path.join(finalDir, outName);
    let muxReport = { paddedWithSilence: false };
    if (audioMeta) {
      muxReport = muxAudioTrack({
        ffmpegPath,
        videoOnly,
        audioPath: audioMeta.audioPath,
        srcAudioDurationSec: audioMeta.durationSec,
        totalDuration,
        finalOut
      });
    } else {
      fs.copyFileSync(videoOnly, finalOut);
    }

    // 3. Independent Post-Render Full Decode & Frame/Audio Verification!
    const verification = verifyOutputMedia({
      ffmpegPath,
      finalOut,
      expectedWidth: width,
      expectedHeight: height,
      expectedFps: fps,
      expectedFrames: totalFrames,
      expectedDuration: totalDuration,
      expectAudio: Boolean(audioMeta)
    });

    // Generate 4-panel Director QA Contact Sheet
    const qaSheet = path.join(qaDir, 'director_contact_sheet.png');
    const stepSec = Math.max(0.25, totalDuration / 4);
    spawnSync(ffmpegPath, [
      '-y', '-loglevel', 'error',
      '-i', finalOut,
      '-vf', `fps=1/${stepSec.toFixed(3)},scale=480:-1,tile=4x1`,
      '-frames:v', '1',
      qaSheet
    ], { stdio: 'ignore' });

    const elapsedSec = ((Date.now() - tStart) / 1000).toFixed(1);
    const sizeMb = (fs.statSync(finalOut).size / (1024 * 1024)).toFixed(2);
    console.log(JSON.stringify({
      ok: true,
      engine: 'SeraYun Spatial Cinema WebGL2 v2.2',
      mode,
      output_mp4: finalOut,
      size_mb: Number(sizeMb),
      expected_duration_sec: totalDuration,
      expected_frames: totalFrames,
      ...verification,
      audio_padded_with_silence: muxReport.paddedWithSilence,
      render_time_sec: Number(elapsedSec),
      effective_fps: Number((totalFrames / Math.max(0.001, Number(elapsedSec))).toFixed(2)),
      qa_contact_sheet: qaSheet
    }, null, 2));
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMainModule) {
  main().catch(err => {
    console.error(`[SeraYun Spatial Cinema ERROR] ${err.message || err}`);
    process.exit(1);
  });
}
