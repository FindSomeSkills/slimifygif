import {
  decodeGif, composeFrames, encodeGif, rotateFrames, retime, reverseFrames, dropFrames,
} from '../lib/gifcore.js';

const fileInput = document.querySelector('#file');
const canvas = document.querySelector('#preview');
const rotateSel = document.querySelector('#rotate');
const speedSel = document.querySelector('#speed');
const reverseBox = document.querySelector('#reverse');
const thinSel = document.querySelector('#thin');
const runBtn = document.querySelector('#run');
const download = document.querySelector('#download');
const status = document.querySelector('#status');
const meta = document.querySelector('#meta');

let base = null;
let name = 'image.gif';
let url = null;
let sourceBuf = null;

const kb = (n) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(2) + ' MB' : Math.round(n / 1024) + ' KB');

// 任何一项改动都没选，就是原文件；这时不重编码，直接给回原文件
function isDirty() {
  return Number(rotateSel.value) !== 0
    || Number(speedSel.value) !== 1
    || reverseBox.checked
    || Number(thinSel.value) >= 2;
}

function apply() {
  if (!base) return null;
  let she = rotateFrames(base, Number(rotateSel.value));
  she = retime(she, Number(speedSel.value));
  if (reverseBox.checked) she = reverseFrames(she);
  she = dropFrames(she, Number(thinSel.value));
  return she;
}

function preview(she) {
  if (!she) return;
  canvas.width = she.width;
  canvas.height = she.height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(she.frames[0].data), she.width, she.height), 0, 0);
  meta.textContent = `${she.width} × ${she.height} · ${she.frames.length} frames`;
}

async function loadFile(file) {
  if (!file) return;
  name = file.name || 'image.gif';
  status.textContent = 'Reading file…';
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    sourceBuf = buf;
    base = composeFrames(decodeGif(buf));
    preview(apply());
    status.textContent = 'Loaded. Change the options, then export.';
    runBtn.disabled = false;
    download.hidden = true;
  } catch (err) {
    console.error('[editor] read failed', err);
    base = null;
    runBtn.disabled = true;
    status.textContent = 'That file could not be read as a GIF.';
  }
}

fileInput.addEventListener('change', () => loadFile(fileInput.files && fileInput.files[0]));

// 同一句「Drop a GIF here」，编辑页也要真能拖
drop.addEventListener('dragenter', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('dragover');
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) loadFile(f);
});

for (const el of [rotateSel, speedSel, thinSel, reverseBox]) {
  el.addEventListener('change', () => preview(apply()));
}

runBtn.addEventListener('click', async () => {
  const she = apply();
  if (!she) return;
  runBtn.disabled = true;
  status.textContent = 'Rendering…';
  await new Promise((r) => setTimeout(r, 30));
  try {
    const unchanged = !isDirty() && sourceBuf;
    const bytes = unchanged ? sourceBuf : encodeGif(she, 256);
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([bytes], { type: 'image/gif' }));
    download.href = url;
    download.download = unchanged ? name : name.replace(/\.gif$/i, '') + '-edited.gif';
    download.hidden = false;
    status.textContent = unchanged
      ? `Nothing changed — here is your file, ${kb(bytes.length)}, untouched.`
      : `Ready: ${kb(bytes.length)}, ${she.frames.length} frames.`;
  } catch (err) {
    console.error('[editor] export failed', err);
    status.textContent = 'Export failed on this file.';
  } finally {
    runBtn.disabled = false;
  }
});
