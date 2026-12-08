// GIF 处理核心：解码、合成、缩放/旋转/变速/倒序/删帧、重编码、压到目标体积。
// 纯函数，不碰 DOM 也不碰 canvas —— 所以能在 Node 里直接跑测试（scripts/test-gifcore.mjs）。
import { parseGIF, decompressFrames } from 'gifuct-js';
// gifenc 两种构建的 default 不是同一个东西：
//   CJS（dist/gifenc.js）  default = { GIFEncoder, quantize, applyPalette, … }
//   ESM（dist/gifenc.esm.js）default = GIFEncoder 函数本身（export { ct as GIFEncoder, Bt as default }，Bt 就是 ct）
// 所以 `import gifenc from 'gifenc'` 再解构，在 Node（走 CJS）能过，在 Vite（走 ESM）会拿到 undefined，
// 表现为点了 Compress 只显示 "Compression failed on this file."
// 线上 2026-12-09 就是这个故障。改成命名空间取 + 两种形状兜底，Node 与浏览器都成立。
import * as gifencNs from 'gifenc';
const pick = (name) => gifencNs[name] ?? gifencNs.default?.[name];
const GIFEncoder = pick('GIFEncoder');
const quantize = pick('quantize');
const applyPalette = pick('applyPalette');
if (typeof GIFEncoder !== 'function' || typeof quantize !== 'function' || typeof applyPalette !== 'function') {
  // 只在控制台报，不打断页面其它功能（解码、预览还能用）
  console.error('[gifcore] gifenc 载入不完整', { GIFEncoder, quantize, applyPalette });
}

export function decodeGif(buffer) {
  const gif = parseGIF(buffer);
  const frames = decompressFrames(gif, true);
  if (!frames.length) throw new Error('No frames found in this file.');
  return { width: gif.lsd.width, height: gif.lsd.height, frames };
}

function clearRect(buf, width, rect) {
  for (let y = 0; y < rect.height; y += 1) {
    const start = ((rect.top + y) * width + rect.left) * 4;
    buf.fill(0, start, start + rect.width * 4);
  }
}

// 把局部 patch 逐帧贴到整幅画布上，得到每帧完整 RGBA。
export function composeFrames(decoded) {
  const { width, height, frames } = decoded;
  let canvas = new Uint8ClampedArray(width * height * 4);
  const out = [];
  let prev = null;
  let prevDisposal = 0;
  for (const frame of frames) {
    if (prev && prevDisposal === 2) clearRect(canvas, width, prev);
    const { top, left, width: pw, height: ph } = frame.dims;
    if (left + pw > width || top + ph > height) continue;
    for (let y = 0; y < ph; y += 1) {
      const srcStart = y * pw * 4;
      const dstStart = ((top + y) * width + left) * 4;
      canvas.set(frame.patch.subarray(srcStart, srcStart + pw * 4), dstStart);
    }
    out.push({ data: new Uint8ClampedArray(canvas), delay: Math.max(frame.delay || 10, 2) });
    prev = { top, left, width: pw, height: ph };
    prevDisposal = frame.disposalType || 0;
  }
  return { width, height, frames: out };
}

export function scaleFrames({ width, height, frames }, factor) {
  if (factor >= 1) return { width, height, frames };
  const w = Math.max(1, Math.round(width * factor));
  const h = Math.max(1, Math.round(height * factor));
  const out = frames.map((frame) => {
    const dst = new Uint8ClampedArray(w * h * 4);
    const sx = width / w;
    const sy = height / h;
    for (let y = 0; y < h; y += 1) {
      const y0 = Math.floor(y * sy);
      const y1 = Math.min(height, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
      for (let x = 0; x < w; x += 1) {
        const x0 = Math.floor(x * sx);
        const x1 = Math.min(width, Math.max(x0 + 1, Math.floor((x + 1) * sx)));
        let r = 0, g = 0, b = 0, a = 0, n = 0;
        for (let yy = y0; yy < y1; yy += 1) {
          for (let xx = x0; xx < x1; xx += 1) {
            const i = (yy * width + xx) * 4;
            r += frame.data[i]; g += frame.data[i + 1]; b += frame.data[i + 2]; a += frame.data[i + 3];
            n += 1;
          }
        }
        const o = (y * w + x) * 4;
        dst[o] = r / n; dst[o + 1] = g / n; dst[o + 2] = b / n; dst[o + 3] = a / n;
      }
    }
    return { data: dst, delay: frame.delay };
  });
  return { width: w, height: h, frames: out };
}

export function rotateFrames({ width, height, frames }, degrees) {
  const d = ((degrees % 360) + 360) % 360;
  if (d === 0) return { width, height, frames };
  if (d === 180) {
    const out = frames.map((f) => {
      const dst = new Uint8ClampedArray(f.data.length);
      for (let i = 0, j = f.data.length - 4; i < f.data.length; i += 4, j -= 4) {
        dst[i] = f.data[j]; dst[i + 1] = f.data[j + 1]; dst[i + 2] = f.data[j + 2]; dst[i + 3] = f.data[j + 3];
      }
      return { data: dst, delay: f.delay };
    });
    return { width, height, frames: out };
  }
  const w = height;
  const h = width;
  const out = frames.map((f) => {
    const dst = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const src = (y * width + x) * 4;
        const nx = d === 90 ? height - 1 - y : y;
        const ny = d === 90 ? x : width - 1 - x;
        const o = (ny * w + nx) * 4;
        dst[o] = f.data[src]; dst[o + 1] = f.data[src + 1]; dst[o + 2] = f.data[src + 2]; dst[o + 3] = f.data[src + 3];
      }
    }
    return { data: dst, delay: f.delay };
  });
  return { width: w, height: h, frames: out };
}

export function retime({ width, height, frames }, speed) {
  if (!speed || speed === 1) return { width, height, frames };
  const out = frames.map((f) => ({ data: f.data, delay: Math.max(2, Math.round(f.delay / speed)) }));
  return { width, height, frames: out };
}

export function reverseFrames({ width, height, frames }) {
  return { width, height, frames: [...frames].reverse() };
}

export function dropFrames({ width, height, frames }, every) {
  if (!every || every < 2) return { width, height, frames };
  const kept = frames.filter((_, i) => i % every === 0);
  return { width, height, frames: kept.length ? kept : frames };
}

export function encodeGif({ width, height, frames }, colors = 256) {
  if (typeof GIFEncoder !== 'function') throw new Error('gifenc encoder unavailable');
  const gif = GIFEncoder();
  for (const frame of frames) {
    const rgba = frame.data;
    const palette = quantize(rgba, Math.max(2, Math.min(256, colors)), { format: 'rgb565' });
    const index = applyPalette(rgba, palette, 'rgb565');
    gif.writeFrame(index, width, height, { palette, delay: frame.delay });
  }
  gif.finish();
  return gif.bytes();
}

// 压到目标体积（字节）。先降帧、再降尺寸、最后降色数；返回实际用到的参数。
export function compressToTarget(she, targetBytes, opts = {}) {
  const minScale = opts.minScale ?? 0.25;
  const attempts = [
    { step: 1, scale: 1, colors: 256 },
    { step: 1, scale: 1, colors: 128 },
    { step: 2, scale: 1, colors: 128 },
    { step: 2, scale: 0.75, colors: 96 },
    { step: 3, scale: 0.6, colors: 64 },
    { step: 4, scale: 0.5, colors: 48 },
    { step: 5, scale: 0.4, colors: 32 },
    { step: 6, scale: minScale, colors: 32 },
  ];
  let last = null;
  for (const a of attempts) {
    let cur = dropFrames(she, a.step);
    cur = scaleFrames(cur, a.scale);
    const bytes = encodeGif(cur, a.colors);
    last = { bytes, ...a };
    if (bytes.length <= targetBytes) return last;
  }
  return last;
}
