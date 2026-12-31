// Render the README demo from the repository's synthetic demo data.
//
// Requirements:
//   - Microsoft Edge or Google Chrome (set EDGE_PATH / CHROME_PATH to override)
//   - ffmpeg (set FFMPEG_BIN to override; ffmpeg-static is detected if installed)
//
// The script never reads prototypes/data.json. It builds direction-c.html with
// MEMORY_STAR_MAP_DATA pointing at prototypes/demo-data.json, verifies the
// runtime provenance marker, records the result with Page.startScreencast, and
// restores any previously built pages before exiting.

import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')
const demoData = path.join(repoRoot, 'prototypes', 'demo-data.json')
const outputDir = path.join(repoRoot, 'docs', 'media')
const pagePath = path.join(repoRoot, 'prototypes', 'directions', 'direction-c.html')
const pageUrl = pathToFileURL(pagePath).href + '?embed=1'
const generatedFiles = [
  path.join(repoRoot, 'prototypes', 'layered-galaxy.html'),
  path.join(repoRoot, 'prototypes', 'directions', 'direction-a.html'),
  path.join(repoRoot, 'prototypes', 'directions', 'direction-b.html'),
  pagePath,
]
const WIDTH = 1440
const HEIGHT = 900
const FPS = 30
const args = new Set(process.argv.slice(2))
const keepFrames = args.has('--keep-frames')
const skipBuild = args.has('--no-build')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const DEMO_CSS = `
.dir-hint { display: none !important; }
#demoChrome {
  position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: hidden;
  color: #f3f7ff;
  font-family: "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif;
  -webkit-font-smoothing: antialiased;
}
#demoChrome *, #demoChrome *::before, #demoChrome *::after { box-sizing: border-box; }
#demoChrome .demo-title-card {
  position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: flex-start;
  padding: 0 112px 28px; opacity: 0;
  background:
    radial-gradient(ellipse at 80% 36%, rgba(34, 64, 120, .26) 0%, rgba(8, 14, 28, 0) 48%),
    linear-gradient(96deg, rgba(3, 7, 16, .96) 0%, rgba(3, 7, 16, .90) 32%, rgba(3, 7, 16, .62) 62%, rgba(3, 7, 16, .28) 100%);
  transition: opacity 800ms cubic-bezier(.4, 0, .2, 1);
}
#demoChrome .demo-title-card.demo-outro {
  background:
    radial-gradient(ellipse at 72% 34%, rgba(39, 79, 140, .30) 0%, rgba(8, 14, 28, 0) 50%),
    linear-gradient(96deg, rgba(3, 7, 16, .97) 0%, rgba(3, 7, 16, .92) 34%, rgba(3, 7, 16, .62) 70%, rgba(3, 7, 16, .44) 100%);
}
#demoChrome .demo-title-card.is-visible { opacity: 1; }
#demoChrome .demo-title-card > * {
  opacity: 0; transform: translateY(14px);
  transition: opacity 850ms cubic-bezier(.2, .8, .2, 1), transform 850ms cubic-bezier(.2, .8, .2, 1);
}
#demoChrome .demo-title-card.is-visible > * { opacity: 1; transform: translateY(0); }
#demoChrome .demo-title-card.is-visible > *:nth-child(1) { transition-delay: 80ms; }
#demoChrome .demo-title-card.is-visible > *:nth-child(2) { transition-delay: 150ms; }
#demoChrome .demo-title-card.is-visible > *:nth-child(3) { transition-delay: 230ms; }
#demoChrome .demo-title-card.is-visible > *:nth-child(4) { transition-delay: 300ms; }
#demoChrome .demo-title-card.is-visible > *:nth-child(5) { transition-delay: 380ms; }
#demoChrome .demo-title-card.is-visible > *:nth-child(6) { transition-delay: 460ms; }
#demoChrome .demo-title-card.is-visible > *:nth-child(7) { transition-delay: 540ms; }
#demoChrome .demo-kicker {
  color: #a8c7ff; font-family: "Cascadia Mono", "Cascadia Code", Consolas, monospace;
  font-size: 12.5px; font-weight: 600; letter-spacing: .38em; line-height: 1.5; text-transform: uppercase;
}
#demoChrome .demo-title-card h1 {
  margin: 24px 0 0; color: #f7faff; font-size: clamp(64px, 6.4vw, 94px); font-weight: 650;
  letter-spacing: .06em; line-height: 1.04; text-shadow: 0 0 36px rgba(126, 170, 255, .18);
}
#demoChrome .demo-outro h1 { font-size: clamp(58px, 5.8vw, 84px); }
#demoChrome .demo-rule {
  width: 58px; height: 2px; margin: 28px 0 25px;
  background: linear-gradient(90deg, #c9ddff 0%, rgba(201, 221, 255, 0) 100%);
}
#demoChrome .demo-title-card p {
  margin: 0; color: rgba(233, 242, 255, .90); font-size: clamp(20px, 1.8vw, 27px);
  font-weight: 400; letter-spacing: .04em; line-height: 1.5;
}
#demoChrome .demo-meta {
  margin-top: 27px; color: rgba(196, 216, 255, .52); font-family: "Cascadia Mono", "Cascadia Code", Consolas, monospace;
  font-size: 10.5px; font-weight: 500; letter-spacing: .25em; line-height: 1.5;
}
#demoChrome .demo-command {
  display: inline-flex; align-items: center; gap: 12px; margin-top: 30px; padding: 12px 18px 12px 17px;
  border: 1px solid rgba(161, 194, 255, .26); border-radius: 10px;
  background: rgba(9, 16, 31, .64); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .04), 0 14px 32px rgba(0, 0, 0, .18);
  color: #e7f0ff; font-family: "Cascadia Mono", "Cascadia Code", Consolas, monospace; font-size: 16px; font-weight: 600; line-height: 1;
}
#demoChrome .demo-command span { color: #82acff; }
#demoChrome .demo-disclaimer {
  display: flex; align-items: center; gap: 9px; margin-top: 28px;
  color: rgba(207, 222, 250, .68); font-size: 13px; letter-spacing: .02em; line-height: 1.5;
}
#demoChrome .demo-disclaimer svg { flex: 0 0 auto; opacity: .72; }
#demoChrome #demoCaption {
  position: absolute; left: 64px; bottom: 62px; width: min(590px, calc(100vw - 128px));
  padding: 16px 22px 17px; border: 1px solid rgba(160, 190, 255, .18); border-radius: 15px;
  background: linear-gradient(135deg, rgba(9, 15, 29, .94) 0%, rgba(9, 15, 29, .78) 100%);
  box-shadow: 0 18px 48px rgba(0, 0, 0, .34), inset 0 1px 0 rgba(255, 255, 255, .05);
  opacity: 0; transform: translateY(10px);
  transition: opacity 300ms ease, transform 480ms cubic-bezier(.2, .8, .2, 1);
}
#demoChrome #demoCaption.is-visible { opacity: 1; transform: translateY(0); }
#demoChrome .demo-caption-head {
  display: flex; align-items: center; gap: 9px; margin-bottom: 8px;
  color: #8fb6ff; font-family: "Cascadia Mono", "Cascadia Code", Consolas, monospace;
  font-size: 10.5px; font-weight: 600; letter-spacing: .18em; line-height: 1.4;
}
#demoChrome #demoCaptionIndex { color: #d9e7ff; }
#demoChrome .demo-caption-rule { width: 22px; height: 1px; background: rgba(160, 190, 255, .38); }
#demoChrome #demoCaptionTitle { color: #f7faff; font-size: 22px; font-weight: 650; letter-spacing: .03em; line-height: 1.35; }
#demoChrome #demoCaptionSub { margin-top: 4px; color: rgba(215, 228, 252, .72); font-size: 14.5px; font-weight: 400; letter-spacing: .012em; line-height: 1.55; }
#demoChrome #demoBadge {
  position: absolute; left: 66px; bottom: 25px; display: flex; align-items: center; gap: 8px;
  color: rgba(205, 220, 245, .48); font-family: "Cascadia Mono", "Cascadia Code", Consolas, monospace;
  font-size: 10.5px; font-weight: 500; letter-spacing: .16em; line-height: 1.4;
  opacity: 0; transition: opacity 400ms ease;
}
#demoChrome #demoBadge.is-visible { opacity: 1; }
#demoChrome #demoBadge .demo-badge-dot { width: 5px; height: 5px; border-radius: 50%; background: #8fb7ff; box-shadow: 0 0 8px rgba(143, 183, 255, .7); }
#demoChrome #demoCursor {
  position: absolute; left: 0; top: 0; width: 30px; height: 30px; z-index: 10;
  opacity: 0; transform: translate3d(1000px, 520px, 0);
  transition-property: transform, opacity; transition-duration: 0ms;
  transition-timing-function: cubic-bezier(.2, .8, .2, 1);
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, .42));
  will-change: transform;
}
#demoChrome #demoCursor.is-visible { opacity: 1; }
#demoChrome #demoCursor svg { display: block; transform-origin: 4px 3px; transition: transform 110ms ease-out; }
#demoChrome #demoCursor.is-pressed svg { transform: scale(.84); }
#demoChrome .demo-ripple {
  position: absolute; width: 30px; height: 30px; border: 1.5px solid rgba(166, 201, 255, .84);
  border-radius: 50%; opacity: 0; transform: translate(-50%, -50%) scale(.35);
}
`;

const DEMO_HTML = `
  <div id="demoIntro" class="demo-title-card">
    <div class="demo-kicker">MEMORY STAR MAP · PRODUCT TOUR</div>
    <h1>记忆星图</h1>
    <div class="demo-rule"></div>
    <p>本地优先的 AI 编程会话知识图谱</p>
    <div class="demo-meta">INTERACTIVE · SELF-HOSTED · OPEN SOURCE</div>
  </div>
  <div id="demoOutro" class="demo-title-card demo-outro">
    <div class="demo-kicker">OPEN SOURCE · LOCAL-FIRST · SELF-HOSTED</div>
    <h1>记忆星图</h1>
    <div class="demo-rule"></div>
    <p>本地优先的 AI 编程会话知识图谱</p>
    <div class="demo-command"><span>$</span> npm start</div>
    <div class="demo-meta">SELF-HOSTED · BRING YOUR OWN SOURCES</div>
    <div class="demo-disclaimer">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="15" r="1.2" fill="currentColor"/></svg>
      合成数据演示 · 不含任何真实会话
    </div>
  </div>
  <div id="demoCaption">
    <div class="demo-caption-head"><span id="demoCaptionIndex">01</span><span class="demo-caption-rule"></span><span id="demoCaptionKicker">EXPLORE</span></div>
    <div id="demoCaptionTitle"></div>
    <div id="demoCaptionSub"></div>
  </div>
  <div id="demoBadge"><span class="demo-badge-dot"></span>SYNTHETIC DEMO DATA</div>
  <div id="demoCursor">
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
      <path d="M4.2 3.2 4.2 23.1 9.7 17.8 13.5 25.6 17.3 23.8 13.5 16.2 21.6 16.2Z" fill="#ffffff" stroke="#0b1220" stroke-width="1.5" stroke-linejoin="round"/>
    </svg>
  </div>
`;

function installDemoChrome(css, markup) {
  const style = document.createElement('style');
  style.id = 'demoChromeStyle';
  style.textContent = css;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'demoChrome';
  root.innerHTML = markup;
  document.body.appendChild(root);
  document.documentElement.style.overflow = 'hidden';

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const intro = root.querySelector('#demoIntro');
  const outro = root.querySelector('#demoOutro');
  const caption = root.querySelector('#demoCaption');
  const badge = root.querySelector('#demoBadge');
  const cursor = root.querySelector('#demoCursor');
  const captionIndex = root.querySelector('#demoCaptionIndex');
  const captionKicker = root.querySelector('#demoCaptionKicker');
  const captionTitle = root.querySelector('#demoCaptionTitle');
  const captionSub = root.querySelector('#demoCaptionSub');
  let cursorX = 1000;
  let cursorY = 520;

  window.__demo = {
    showIntro() { intro.classList.add('is-visible'); },
    hideIntro() { intro.classList.remove('is-visible'); },
    showOutro() { outro.classList.add('is-visible'); },
    hideOutro() { outro.classList.remove('is-visible'); },
    setBadge(visible) { badge.classList.toggle('is-visible', Boolean(visible)); },
    showCursor(x, y) {
      cursorX = x;
      cursorY = y;
      cursor.style.transitionDuration = '0ms';
      cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      cursor.classList.add('is-visible');
    },
    hideCursor() { cursor.classList.remove('is-visible'); },
    moveCursor(x, y, duration = 700) {
      cursorX = x;
      cursorY = y;
      cursor.style.transitionDuration = `${duration}ms, 0ms`;
      cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    },
    downCursor() { cursor.classList.add('is-pressed'); },
    upCursor() { cursor.classList.remove('is-pressed'); },
    ripple(x = cursorX, y = cursorY) {
      const ripple = document.createElement('div');
      ripple.className = 'demo-ripple';
      ripple.style.left = `${x}px`;
      ripple.style.top = `${y}px`;
      root.appendChild(ripple);
      const animation = ripple.animate([
        { opacity: 0.86, transform: 'translate(-50%, -50%) scale(.35)' },
        { opacity: 0, transform: 'translate(-50%, -50%) scale(1.45)' },
      ], { duration: 520, easing: 'cubic-bezier(.2, .8, .2, 1)' });
      animation.onfinish = () => ripple.remove();
    },
    clickEffect() {
      cursor.classList.add('is-pressed');
      window.__demo.ripple();
      setTimeout(() => cursor.classList.remove('is-pressed'), 160);
    },
    async setCaption(index, kicker, title, sub) {
      if (caption.classList.contains('is-visible')) {
        caption.classList.remove('is-visible');
        await wait(260);
      }
      captionIndex.textContent = index;
      captionKicker.textContent = kicker;
      captionTitle.textContent = title;
      captionSub.textContent = sub;
      caption.classList.add('is-visible');
      await wait(380);
    },
    async hideCaption() {
      caption.classList.remove('is-visible');
      await wait(280);
    },
  };
  return true;
}

function workPath(...parts) {
  return path.join(os.tmpdir(), 'memory-star-map-demo', ...parts);
}

function findOnPath(command) {
  const probe = process.platform === 'win32' ? 'where.exe' : 'which';
  const result = spawnSync(probe, [command], { encoding: 'utf8' });
  if (result.status !== 0) return null;
  return String(result.stdout || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean) || null;
}

function resolveBrowser() {
  const candidates = [
    process.env.EDGE_PATH,
    process.env.CHROME_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    findOnPath('msedge'),
    findOnPath('google-chrome'),
    findOnPath('chromium'),
  ].filter(Boolean);
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('No Chromium browser found. Set EDGE_PATH or CHROME_PATH.');
  return found;
}

function resolveFfmpeg() {
  const candidates = [process.env.FFMPEG_BIN, process.env.FFMPEG_PATH];
  try {
    const require = createRequire(import.meta.url);
    const ffmpegStatic = require('ffmpeg-static');
    if (typeof ffmpegStatic === 'string') candidates.push(ffmpegStatic);
  } catch {
    // Optional dev helper.
  }
  candidates.push(findOnPath('ffmpeg'));
  const found = candidates.filter(Boolean).find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('ffmpeg is required. Set FFMPEG_BIN or install ffmpeg on PATH.');
  return found;
}

function runBuild(withDemo) {
  const env = { ...process.env };
  if (withDemo) env.MEMORY_STAR_MAP_DATA = demoData;
  else delete env.MEMORY_STAR_MAP_DATA;
  for (const script of ['prototypes/build-layered.mjs', 'prototypes/directions/build-directions.mjs']) {
    const result = spawnSync(process.execPath, [script], { cwd: repoRoot, env, encoding: 'utf8' });
    if (result.status !== 0) {
      throw new Error(`Build failed: ${script}\n${result.stdout || ''}\n${result.stderr || ''}`);
    }
  }
}

function backupGeneratedFiles() {
  const backups = new Map();
  for (const file of generatedFiles) {
    backups.set(file, fs.existsSync(file) ? fs.readFileSync(file) : null);
  }
  return backups;
}

function restoreGeneratedFiles(backups) {
  for (const [file, data] of backups) {
    if (data) fs.writeFileSync(file, data);
    else fs.rmSync(file, { force: true });
  }
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitFor(fn, timeoutMs = 10000, label = 'condition') {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      if (await fn()) return true;
    } catch {
      // keep waiting
    }
    await sleep(80);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function connectCdp(browserPath, port, profile) {
  const child = spawn(browserPath, [
    '--headless=new',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-allow-origins=*',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  try {
    await waitFor(async () => (await fetch(`http://127.0.0.1:${port}/json/version`)).ok, 15000, 'browser debugging port');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const target = targets.find((entry) => entry.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    let nextId = 0;
    const pending = new Map();
    const errors = [];
    let recording = null;
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const request = pending.get(message.id);
        pending.delete(message.id);
        if (!request) return;
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') {
        errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text || 'Runtime exception');
      } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        errors.push(message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '));
      } else if (message.method === 'Page.screencastFrame') {
        const frame = message.params;
        if (recording) {
          recording.frames.push({
            data: frame.data,
            timestamp: Number(frame.metadata?.monotonicTimestamp) * 1000 || Date.now(),
          });
        }
        send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
      }
    });
    const evaluate = async (expression) => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      }
      return result.result?.value;
    };
    const mouseMove = (x, y, extra = {}) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', ...extra });
    const mousePressed = (x, y, extra = {}) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, ...extra });
    const mouseReleased = (x, y, extra = {}) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, ...extra });
    return { child, ws, send, evaluate, mouseMove, mousePressed, mouseReleased, errors, get recording() { return recording; }, set recording(value) { recording = value; } };
  } catch (error) {
    child.kill();
    throw error;
  }
}

function elementCenterExpression(selector, rootSelector = '') {
  return `(() => {
    const root = ${rootSelector ? `document.querySelector(${JSON.stringify(rootSelector)})` : 'document'};
    if (!root) return null;
    const elements = [...root.querySelectorAll(${JSON.stringify(selector)})];
    const element = elements.find((item) => {
      if (!item.getClientRects().length) return false;
      const rect = item.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height };
  })()`;
}

async function renderFrames(frames, targetDir) {
  const firstTime = frames[0].timestamp;
  const endTime = frames[frames.length - 1].timestamp;
  const durationMs = Math.max(1, endTime - firstTime);
  const totalFrames = Math.max(1, Math.round((durationMs / 1000) * FPS));
  const targets = Array.from({ length: totalFrames }, (_, index) => (index / FPS) * 1000);
  let sourceIndex = 0;
  let written = 0;
  fs.mkdirSync(targetDir, { recursive: true });
  for (let index = 0; index < targets.length; index += 1) {
    const target = targets[index];
    while (sourceIndex + 1 < frames.length && frames[sourceIndex + 1].timestamp - firstTime <= target) sourceIndex += 1;
    const file = path.join(targetDir, `frame-${String(index + 1).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(frames[sourceIndex].data, 'base64'));
    written += 1;
  }
  return { totalFrames: written, durationMs, firstTime };
}

async function main() {
  if (!fs.existsSync(demoData)) throw new Error('prototypes/demo-data.json is missing');
  const ffmpeg = resolveFfmpeg();
  const browser = resolveBrowser();
  fs.mkdirSync(outputDir, { recursive: true });
  const work = workPath(String(Date.now()));
  const profile = path.join(work, 'profile');
  const framesDir = path.join(work, 'frames');
  fs.mkdirSync(profile, { recursive: true });

  const backups = skipBuild ? new Map() : backupGeneratedFiles();
  let cdp = null;
  try {
    if (!skipBuild) {
      runBuild(true);
      const demoHtml = fs.readFileSync(pagePath, 'utf8');
      if (!demoHtml.includes('demo://synthetic')) {
        throw new Error('Demo build does not contain the synthetic provenance marker');
      }
    }

    const port = await freePort();
    cdp = await connectCdp(browser, port, profile);
    const { send, evaluate, mouseMove, mousePressed, mouseReleased, errors } = cdp;
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await send('Page.navigate', { url: pageUrl });
    await waitFor(async () => await evaluate('document.readyState === "complete" && Boolean(window.__mgProto) && Boolean(window.__KG_DATA__)'), 15000, 'demo app boot');
    await sleep(1800);

    const provenance = await evaluate(`(() => {
      const data = window.__KG_DATA__;
      return {
        root: data.meta && data.meta.root,
        note: data.meta && data.meta.note,
        sessions: data.sessions.length,
        docs: data.docs.length,
        groups: data.groups.map((group) => group.label),
      };
    })()`);
    if (provenance.root !== 'demo://synthetic' || !provenance.note.includes('不含任何真实会话')) {
      throw new Error('Runtime data is not the synthetic demo dataset');
    }

    await evaluate(`(${installDemoChrome.toString()})(${JSON.stringify(DEMO_CSS)}, ${JSON.stringify(DEMO_HTML)})`);
    await evaluate('window.__demo.showIntro()');
    await sleep(1500);

    await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: WIDTH, maxHeight: HEIGHT, everyNthFrame: 1 });
    cdp.recording = { frames: [] };
    await waitFor(async () => cdp.recording && cdp.recording.frames.length > 0, 5000, 'first screencast frame');
    const firstTimestamp = cdp.recording.frames[0].timestamp;
    const marks = {};
    const mark = (name) => {
      const frames = cdp.recording ? cdp.recording.frames : [];
      marks[name] = frames.length ? (frames[frames.length - 1].timestamp - firstTimestamp) / 1000 : 0;
    };
    const framesNow = () => cdp.recording ? cdp.recording.frames : [];
    const movePointer = async (x, y, duration = 700) => {
      await evaluate(`window.__demo.moveCursor(${x}, ${y}, ${duration})`);
      await sleep(duration + 90);
      await mouseMove(x, y);
    };
    const clickPointer = async (x, y) => {
      await evaluate('window.__demo.clickEffect()');
      await mousePressed(x, y);
      await sleep(65);
      await mouseReleased(x, y);
    };
    const elementCenter = async (selector, rootSelector = '') => {
      const point = await evaluate(elementCenterExpression(selector, rootSelector));
      if (!point) throw new Error(`Element not found: ${rootSelector || ''} ${selector}`);
      return point;
    };

    await sleep(380);
    mark('introHold');
    await sleep(1650);
    await evaluate('window.__demo.hideIntro()');
    await sleep(860);
    await evaluate('window.__demo.setBadge(true)');
    await evaluate('window.__demo.showCursor(1000, 520)');
    mark('previewStart');

    const exploreCaption = evaluate(`window.__demo.setCaption('01', 'EXPLORE', '探索星图', '亮度 = 权重 · 半径 = 命中消息数')`);
    await exploreCaption;
    await sleep(100);
    let core = await evaluate(`window.__mgProto.getGalaxyScreen('demo-core')`);
    await movePointer(core.x, core.y, 760);
    await sleep(120);
    for (let index = 0; index < 3; index += 1) {
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: core.x, y: core.y, deltaX: 0, deltaY: -170, button: 'none' });
      await sleep(180);
    }
    await sleep(260);
    mark('zoomHold');
    core = await evaluate(`window.__mgProto.getGalaxyScreen('demo-core')`);
    await clickPointer(core.x, core.y);
    await waitFor(async () => await evaluate('window.__mgProto.state.layer === "detail" && window.__mgProto.graph.layer === "detail"'), 7000, 'drill down into demo galaxy');
    await waitFor(async () => await evaluate("document.getElementById('rightRail').getBoundingClientRect().width >= 300"), 6000, 'detail right rail expansion');
    await sleep(650);
    mark('detailReady');

    await evaluate(`window.__demo.setCaption('02', 'HOVER', '悬停 · 先反馈，再展开', '瞬时脉冲后，一跳 ego-network 错峰淡入')`);
    const star = await evaluate(`(() => {
      const p = window.__mgProto;
      const index = p.graph.nodes.findIndex((node) => node.kind === 'star' && node.label === '同步');
      if (index < 0) return null;
      const screen = p.getNodeScreen(index);
      return { index, x: screen.x, y: screen.y };
    })()`);
    if (!star) throw new Error('Demo star 同步 was not found');
    await movePointer(star.x, star.y, 880);
    await waitFor(async () => await evaluate(`window.__mgProto.state.hoverNode === ${star.index}`), 6000, 'hover demo star');
    await sleep(1150);
    mark('hoverHold');

    await clickPointer(star.x, star.y);
    await waitFor(async () => await evaluate('window.__mgProto.state.selectedStar != null'), 6000, 'select demo star');
    await sleep(800);
    mark('selectionHold');
    await evaluate(`window.__demo.setCaption('03', 'EVIDENCE', '选中 · 从星体回到证据', '固定一跳关联，打开星体档案与会话原文')`);
    await sleep(480);
    mark('previewEnd');

    let card = await elementCenter('[data-action="open-doc"]', '#rightRail');
    await movePointer(card.x, card.y, 660);
    card = await elementCenter('[data-action="open-doc"]', '#rightRail');
    await clickPointer(card.x, card.y);
    await waitFor(async () => await evaluate("document.getElementById('readerOverlay') && !document.getElementById('readerOverlay').hidden"), 6000, 'conversation reader');
    await sleep(720);
    mark('readerHold');
    await sleep(950);

    let close = await elementCenter('[data-action="close-reader"]', '#readerOverlay');
    await movePointer(close.x, close.y, 520);
    close = await elementCenter('[data-action="close-reader"]', '#readerOverlay');
    await clickPointer(close.x, close.y);
    await waitFor(async () => await evaluate("document.getElementById('readerOverlay').hidden"), 6000, 'reader close');
    await sleep(440);

    let back = await elementCenter('#backOverviewBtn');
    await movePointer(back.x, back.y, 680);
    back = await elementCenter('#backOverviewBtn');
    await clickPointer(back.x, back.y);
    await waitFor(async () => await evaluate('window.__mgProto.state.layer === "overview"'), 7000, 'overview');
    await sleep(720);
    const collapse = await elementCenter('[data-action="toggle-right-rail"]', '#rightRail');
    await movePointer(collapse.x, collapse.y, 520);
    await clickPointer(collapse.x, collapse.y);
    await waitFor(async () => await evaluate("document.getElementById('rightRail').getBoundingClientRect().width < 120"), 5000, 'right rail collapse');
    await sleep(540);
    await evaluate(`window.__demo.setCaption('04', 'TIME', '时间轴 · 让图谱随范围联动', '拖动直方图刷选，会话、星体、关系与搜索同步过滤')`);
    const bars = await evaluate(`(() => {
      const bars = [...document.querySelectorAll('#timelineHistogram .timeline-bar')]
        .filter((bar) => !bar.classList.contains('is-empty'))
        .map((bar) => bar.getBoundingClientRect());
      return bars.slice(-2).map((rect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }));
    })()`);
    if (bars.length < 2) throw new Error('Not enough timeline bars to demonstrate a brush');
    await movePointer(bars[0].x, bars[0].y, 700);
    await evaluate('window.__demo.downCursor()');
    await evaluate('window.__demo.ripple()');
    await evaluate(`(() => {
      const histogram = document.getElementById('timelineHistogram');
      window.__demoBrush = {
        eventWith(type, x, y) {
          histogram.dispatchEvent(new PointerEvent(type, {
            clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
            pointerId: 51, pointerType: 'mouse', isPrimary: true, bubbles: true, cancelable: true,
          }));
        },
      };
      window.__demoBrush.eventWith('pointerdown', ${bars[0].x}, ${bars[0].y});
    })()`);
    await sleep(80);
    for (let step = 1; step <= 9; step += 1) {
      const x = bars[0].x + ((bars[1].x - bars[0].x) * step) / 9;
      const y = bars[0].y + ((bars[1].y - bars[0].y) * step) / 9;
      await evaluate(`window.__demo.moveCursor(${x}, ${y}, 80)`);
      await evaluate(`window.__demoBrush.eventWith('pointermove', ${x}, ${y})`);
      await sleep(72);
    }
    await sleep(170);
    await evaluate('window.__demo.upCursor()');
    await evaluate(`window.__demoBrush.eventWith('pointerup', ${bars[1].x}, ${bars[1].y})`);
    await waitFor(async () => await evaluate('window.__mgProto.getTimeView().active'), 7000, 'timeline brush filter');
    await sleep(620);
    mark('brushApplied');
    const filtered = await evaluate(`(() => {
      const view = window.__mgProto.getTimeView();
      return {
        active: view.active, sessions: view.sessionCount, total: window.__KG_DATA__.sessions.length, stars: view.starCount,
        summary: document.getElementById('timelineSummary')?.textContent,
        selectedBars: [...document.querySelectorAll('#timelineHistogram .timeline-bar.is-selected')]
          .map((bar) => bar.getAttribute('title')),
      };
    })()`);
    if (!(filtered.active && filtered.sessions > 0 && filtered.sessions < filtered.total)) {
      throw new Error(`Timeline brush did not produce a visible subset: ${JSON.stringify(filtered)}`);
    }
    await sleep(1050);
    mark('previewFilterHold');
    await evaluate('window.__demo.hideCaption()');
    await sleep(280);
    await evaluate('window.__demo.hideCursor()');
    await evaluate('window.__demo.setBadge(false)');
    await evaluate('window.__demo.showOutro()');
    await sleep(1400);
    mark('outroHold');
    await sleep(1900);
    await send('Page.stopScreencast');
    await sleep(160);
    const frames = framesNow();
    if (frames.length < 30) throw new Error('Screencast captured too few frames');
    const sourceFps = frames.length / Math.max(0.001, (frames[frames.length - 1].timestamp - frames[0].timestamp) / 1000);
    if (errors.length) throw new Error(`Browser errors during recording: ${errors.join('\n')}`);

    const resampled = await renderFrames(frames, framesDir);
    const ffmpegArgs = [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-framerate', String(FPS), '-i', path.join(framesDir, 'frame-%05d.jpg'),
      '-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '20',
      '-profile:v', 'high', '-level', '4.0', '-colorspace', 'bt709', '-color_primaries', 'bt709',
      '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-an',
      '-map_metadata', '-1', path.join(outputDir, 'demo-tour.mp4'),
    ];
    const encoded = spawnSync(ffmpeg, ffmpegArgs, { encoding: 'utf8' });
    if (encoded.status !== 0) throw new Error(`MP4 encode failed:\n${encoded.stderr}`);

    // Keep the inline README preview focused on the signature interactions.
    const previewStart = Math.max(0, marks.previewStart);
    const previewDuration = Math.max(1, marks.previewEnd - previewStart);
    const gifArgs = [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-ss', previewStart.toFixed(3), '-t', previewDuration.toFixed(3), '-i', path.join(outputDir, 'demo-tour.mp4'),
      '-vf', 'fps=12,scale=960:-2:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=192:stats_mode=diff:reserve_transparent=0[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
      '-loop', '0', '-map_metadata', '-1', path.join(outputDir, 'demo-tour.gif'),
    ];
    const gif = spawnSync(ffmpeg, gifArgs, { encoding: 'utf8' });
    if (gif.status !== 0) throw new Error(`GIF encode failed:\n${gif.stderr}`);

    const posterTarget = (marks.selectionHold + marks.previewEnd) / 2;
    let posterIndex = 0;
    let posterDistance = Infinity;
    for (let index = 0; index < frames.length; index += 1) {
      const distance = Math.abs((frames[index].timestamp - frames[0].timestamp) / 1000 - posterTarget);
      if (distance < posterDistance) {
        posterDistance = distance;
        posterIndex = index;
      }
    }
    const posterRaw = path.join(work, 'poster.jpg');
    fs.writeFileSync(posterRaw, Buffer.from(frames[posterIndex].data, 'base64'));
    const posterArgs = ['-y', '-hide_banner', '-loglevel', 'error', '-i', posterRaw, '-q:v', '2', '-map_metadata', '-1', path.join(outputDir, 'demo-tour-poster.jpg')];
    const poster = spawnSync(ffmpeg, posterArgs, { encoding: 'utf8' });
    if (poster.status !== 0) throw new Error(`Poster encode failed:\n${poster.stderr}`);

    const mediaProbe = spawnSync(ffmpeg, ['-hide_banner', '-i', path.join(outputDir, 'demo-tour.mp4')], { encoding: 'utf8' });
    const mediaText = `${mediaProbe.stdout || ''}\n${mediaProbe.stderr || ''}`;
    const durationMatch = mediaText.match(/Duration: (\d+):(\d+):([\d.]+)/);
    const videoMatch = mediaText.match(/Video: ([^\s,]+).*?([1-9]\d{1,4})x([1-9]\d{1,4}).*?([\d.]+) fps/);
    if (!durationMatch || !videoMatch || /\bAudio:/.test(mediaText)) {
      throw new Error('MP4 probe failed or unexpectedly contains audio');
    }
    const mediaInfo = {
      durationSeconds: Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3]),
      videoCodec: videoMatch[1],
      width: Number(videoMatch[2]),
      height: Number(videoMatch[3]),
      fps: Number(videoMatch[4]),
      hasAudio: false,
      bt709: /bt709/.test(mediaText),
    };
    if (mediaInfo.videoCodec !== 'h264' || mediaInfo.width !== WIDTH || mediaInfo.height !== HEIGHT ||
      mediaInfo.fps !== FPS || !mediaInfo.bt709) {
      throw new Error(`Unexpected media stream: ${JSON.stringify(mediaInfo)}`);
    }

    const localTokens = [repoRoot, os.homedir()];
    try {
      const username = os.userInfo().username;
      if (username && username.length >= 6) localTokens.push(username);
    } catch {
      // User lookup is optional.
    }
    const leaks = [];
    for (const name of ['demo-tour.mp4', 'demo-tour.gif', 'demo-tour-poster.jpg']) {
      const bytes = fs.readFileSync(path.join(outputDir, name));
      for (const token of localTokens) {
        if (bytes.includes(Buffer.from(token))) leaks.push({ name, token: 'local-path-or-user' });
      }
    }
    if (leaks.length) throw new Error(`Local path or username found in generated media: ${JSON.stringify(leaks)}`);

    const summary = {
      provenance,
      sourceFps: Number(sourceFps.toFixed(2)),
      frames: frames.length,
      outputFrames: resampled.totalFrames,
      durationSeconds: Number((resampled.durationMs / 1000).toFixed(2)),
      marks,
      preview: { start: Number(previewStart.toFixed(2)), duration: Number(previewDuration.toFixed(2)) },
      filtered,
      outputs: ['demo-tour.mp4', 'demo-tour.gif', 'demo-tour-poster.jpg'].map((name) => ({
        name,
        bytes: fs.statSync(path.join(outputDir, name)).size,
      })),
      media: mediaInfo,
      privacyAudit: { localPathTokensChecked: localTokens.length, leaks: leaks.length },
    };
    if (keepFrames) summary.workDir = work;
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    try { cdp?.send('Page.stopScreencast') } catch {}
    try { cdp?.ws.close() } catch {}
    try { cdp?.child.kill() } catch {}
    if (!skipBuild) restoreGeneratedFiles(backups);
    if (!keepFrames) {
      try { fs.rmSync(work, { recursive: true, force: true }) } catch {}
    }
  }
}

main().catch((error) => {
  console.error(error.stack || error.message || String(error));
  process.exitCode = 1;
});
