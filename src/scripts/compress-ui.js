import { decodeGif, composeFrames, compressToTarget } from '../lib/gifcore.js';

const drop = document.querySelector('#drop');
const fileInput = document.querySelector('#file');
const canvas = document.querySelector('#preview');
const targetSel = document.querySelector('#target');
const runBtn = document.querySelector('#run');
const download = document.querySelector('#download');
const status = document.querySelector('#status');
const meta = document.querySelector('#meta');

let current = null;
let sourceName = 'image.gif';
let lastBytes = null;
let lastUrl = null;

const kb = (n) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(2) + ' MB' : Math.round(n / 1024) + ' KB');

function paint(she) {
  const { width, height, frames } = she;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = new ImageData(new Uint8ClampedArray(frames[0].data), width, height);
  ctx.putImageData(img, 0, 0);
}

async function loadFile(file) {
  if (!file) return;
  sourceName = file.name || 'image.gif';
  status.textContent = 'Reading file…';
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    const decoded = decodeGif(buf);
    current = composeFrames(decoded);
    paint(current);
    meta.textContent = `${current.width} × ${current.height} · ${current.frames.length} frames · ${kb(buf.length)}`;
    status.textContent = 'Ready. Pick a target size and press Compress.';
    runBtn.disabled = false;
    download.hidden = true;
  } catch (err) {
    console.error('[compress] read failed', err);
    current = null;
    runBtn.disabled = true;
    status.textContent = 'That file could not be read as a GIF.';
  }
}

fileInput.addEventListener('change', () => loadFile(fileInput.files && fileInput.files[0]));

// 页面上写着「Drop a GIF here」，就得真能拖进来
drop.addEventListener('dragenter', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('dragover');
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) loadFile(f);
});

runBtn.addEventListener('click', async () => {
  if (!current) return;
  runBtn.disabled = true;
  status.textContent = 'Compressing…';
  await new Promise((r) => setTimeout(r, 30));
  try {
    const targetBytes = Number(targetSel.value);
    const out = compressToTarget(current, targetBytes);
    lastBytes = out.bytes;
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(new Blob([lastBytes], { type: 'image/gif' }));
    download.href = lastUrl;
    download.download = sourceName.replace(/\.gif$/i, '') + '-smaller.gif';
    download.hidden = false;
    const hit = lastBytes.length <= targetBytes;
    status.textContent = hit
      ? `Done: ${kb(lastBytes.length)} (target ${kb(targetBytes)}), ${out.step === 1 ? 'every frame kept' : 'frames thinned ×' + out.step}.`
      : `Smallest this pass reached: ${kb(lastBytes.length)} — above the ${kb(targetBytes)} target. Drop to a smaller size or thin more frames.`;
  } catch (err) {
    console.error('[compress] failed', err);
    status.textContent = 'Compression failed on this file.';
  } finally {
    runBtn.disabled = false;
  }
});
