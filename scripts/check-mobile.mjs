// 用真实 Chromium 在 390×844 下量首屏：横向滚动、上传控件与导出按钮是否在视口内。
// 用法：node scripts/check-mobile.mjs <url> [screenshot.png]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] || 'http://127.0.0.1:4399/';
const shot = process.argv[3];
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const W = 390;
const H = 844;

const profile = mkdtempSync(join(tmpdir(), 'sg-chrome-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
let id = 0;
const pending = new Map();
const events = [];

async function targets() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page;
    } catch {}
    await sleep(250);
  }
  throw new Error('Chrome did not expose a page target');
}

function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve, reject) => pending.set(msgId, { resolve, reject }));
}

function once(name) {
  return new Promise((resolve) => events.push({ name, resolve }));
}

try {
  const target = await targets();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method) {
      for (const e of events) if (e.name === msg.method) e.resolve(msg.params);
    }
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: W, height: H, deviceScaleFactor: 1, mobile: true,
  });

  const loaded = once('Page.loadEventFired');
  await send('Page.navigate', { url });
  await loaded;
  await sleep(700);

  const { result } = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const de = document.documentElement;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const boxes = [...document.querySelectorAll('button, input[type=file], a#download')].map((el) => {
        const r = el.getBoundingClientRect();
        return { el: el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''), top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right), inViewport: r.top >= 0 && r.bottom <= vh && r.right <= vw };
      });
      // display:none 的广告位不占屏幕：先过滤掉，否则它的 rect 是 0,0 会被算成「在第一屏」
      const ads = [...document.querySelectorAll('.ad-slot')].filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0).map((el) => {
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), inFirstScreen: r.top < vh };
      });
      return { scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, vw, vh, boxes, ads };
    })()`,
  });

  const m = result.value;
  const overflow = m.scrollWidth - m.clientWidth;
  const fileInput = m.boxes.find((b) => b.el.startsWith('input'));
  const primary = m.boxes.find((b) => b.el === 'button#run');
  const adsInFirstScreen = m.ads.filter((a) => a.inFirstScreen).length;

  const out = {
    viewport: `${m.vw}x${m.vh}`,
    scrollWidth: m.scrollWidth,
    clientWidth: m.clientWidth,
    horizontalOverflowPx: overflow,
    fileInputInViewport: fileInput ? fileInput.inViewport : null,
    exportButtonInViewport: primary ? primary.inViewport : null,
    adSlotsTotal: m.ads.length,
    adSlotsInFirstScreen: adsInFirstScreen,
    controls: m.boxes,
    ads: m.ads,
  };

  if (shot) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(shot, Buffer.from(data, 'base64'));
    out.screenshot = shot;
  }

  console.log(JSON.stringify(out, null, 2));
  // 没有工具控件的页面（博客、条款等）按 N/A 处理，不因此判失败；有控件则必须在首屏内。
  const okAll = overflow <= 0
    && adsInFirstScreen === 0
    && out.fileInputInViewport !== false
    && out.exportButtonInViewport !== false;
  console.log(okAll ? '\nMOBILE OK' : '\nMOBILE FAIL');
  process.exitCode = okAll ? 0 : 1;
} catch (err) {
  console.error('mobile check failed:', err.message);
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill();
}
