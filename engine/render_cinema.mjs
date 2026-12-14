// SeraYun Spatial Cinema ??Parallel GPU WebGL2 Director Renderer
// Zero external npm dependencies (uses Node.js built-in http, WebSocket, fetch, child_process)
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STAGE_HTML = path.join(__dirname, 'stage.html');

function parseArgs(argv) {
  const args = { workers: 3, preview: false, audio: null, script: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--script') args.script = argv[++i];
    else if (a === '--workers') args.workers = Math.max(1, parseInt(argv[++i], 10) || 3);
    else if (a === '--audio') args.audio = argv[++i];
    else if (a === '--preview') args.preview = true;
  }
  if (!args.script) {
    console.error('Usage: node render_cinema.mjs --script <director_script.json> [--workers 3] [--audio bgm.wav] [--preview]');
    process.exit(1);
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
    '/usr/bin/chromium'
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH environment variable.');
}

function findFFmpeg() {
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

    // Wait for WebGL2 textures & script to finish loading
    for (let i = 0; i < 120; i++) {
      const r = await send('Runtime.evaluate', {
        expression: 'window.__CINEMA_ERROR__ ? ("ERR:" + window.__CINEMA_ERROR__) : (window.__CINEMA_READY__ ? "OK" : "WAIT")',
        returnByValue: true
      });
      const v = r.result.value;
      if (v === 'OK') break;
      if (typeof v === 'string' && v.startsWith('ERR:')) throw new Error(v);
      await new Promise(res => setTimeout(res, 100));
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
      await send('Runtime.evaluate', { expression: `window.renderAtTime(${tSec.toFixed(6)});`, returnByValue: true });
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
  const projectDir = path.dirname(scriptPath);
  const cfg = JSON.parse(fs.readFileSync(scriptPath, 'utf-8'));

  const width = cfg.output?.width || 1920;
  const height = cfg.output?.height || 1080;
  const fps = cfg.output?.fps || 60;
  const outName = cfg.output?.filename || 'spatial_cinema_60fps.mp4';
  const credDur = (cfg.credits && cfg.credits.enabled) ? (cfg.credits.duration || 5.0) : 0;
  const totalDuration = cfg.shots.reduce((acc, s) => acc + s.duration, 0) + credDur;
  const totalFrames = Math.round(totalDuration * fps);

  const { server, port } = await startAssetServer(projectDir, scriptPath);

  if (args.preview) {
    console.log(`Live 60fps WebGL2 Preview: http://127.0.0.1:${port}/stage.html?live=1`);
    return;
  }

  const chromePath = findChrome();
  const ffmpegPath = findFFmpeg();
  const finalDir = path.join(projectDir, 'final');
  const qaDir = path.join(projectDir, 'qa');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syc_segs_'));
  fs.mkdirSync(finalDir, { recursive: true });
  fs.mkdirSync(qaDir, { recursive: true });

  const tStart = Date.now();
  console.log(`SeraYun Spatial Cinema: ${width}x${height} @ ${fps}fps | ${totalDuration}s (${totalFrames} frames) | ${args.workers} GPU workers`);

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
    if (args.audio && fs.existsSync(args.audio)) {
      const fadeOutStart = Math.max(0, totalDuration - 2.5).toFixed(2);
      const mRes = spawnSync(ffmpegPath, [
        '-y', '-loglevel', 'error',
        '-i', videoOnly,
        '-i', args.audio,
        '-map', '0:v:0', '-map', '1:a:0',
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
        '-af', `afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart}:d=2.4`,
        '-shortest', '-movflags', '+faststart',
        finalOut
      ], { encoding: 'utf-8' });
      if (mRes.status !== 0) throw new Error(`Audio mux failed: ${mRes.stderr}`);
    } else {
      fs.copyFileSync(videoOnly, finalOut);
    }

    // Generate 4-panel Director QA Contact Sheet
    const qaSheet = path.join(qaDir, 'director_contact_sheet.png');
    const stepSec = Math.max(1, totalDuration / 4);
    spawnSync(ffmpegPath, [
      '-y', '-loglevel', 'error',
      '-i', finalOut,
      '-vf', `fps=1/${stepSec.toFixed(2)},scale=480:-1,tile=4x1`,
      '-frames:v', '1',
      qaSheet
    ], { stdio: 'ignore' });

    const elapsedSec = ((Date.now() - tStart) / 1000).toFixed(1);
    const sizeMb = (fs.statSync(finalOut).size / (1024 * 1024)).toFixed(2);
    console.log(JSON.stringify({
      ok: true,
      engine: 'SeraYun Spatial Cinema WebGL2',
      output_mp4: finalOut,
      size_mb: Number(sizeMb),
      duration_sec: totalDuration,
      frames: totalFrames,
      render_time_sec: Number(elapsedSec),
      qa_contact_sheet: qaSheet
    }, null, 2));
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

