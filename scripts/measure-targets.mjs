// 五个档位到底是「目标值」还是「预设参数」——用真 GIF 逐档跑一遍，报请求值 vs 实际输出。
// 跑法：node scripts/measure-targets.mjs
import gifenc from 'gifenc';
import { decodeGif, composeFrames, compressToTarget } from '../src/lib/gifcore.js';
const { GIFEncoder, quantize, applyPalette } = gifenc;

// 造一个「难压」的样本：480×360、24 帧、每帧都有随机噪声（噪声几乎不可压）
function noisyGif(w, h, frames) {
  const gif = GIFEncoder();
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let f = 0; f < frames; f += 1) {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const box = x > ((f * 24) % w) && x < ((f * 24) % w) + 120 && y > 80 && y < 240;
        rgba[i] = box ? 40 + Math.floor(rnd() * 200) : Math.floor(rnd() * 60);
        rgba[i + 1] = box ? 80 + Math.floor(rnd() * 120) : Math.floor(rnd() * 50);
        rgba[i + 2] = box ? 120 : Math.floor(rnd() * 70);
        rgba[i + 3] = 255;
      }
    }
    const palette = quantize(rgba, 256, { format: 'rgb565' });
    const index = applyPalette(rgba, palette, 'rgb565');
    gif.writeFrame(index, w, h, { palette, delay: 8 });
  }
  gif.finish();
  return gif.bytes();
}

const src = noisyGif(480, 360, 24);
const she = composeFrames(decodeGif(src));
console.log(`样本：${she.width}×${she.height}，${she.frames.length} 帧，源文件 ${src.length} 字节`);
console.log('');
console.log('请求档位 | 目标字节 | 实际输出字节 | 是否 ≤ 目标 | 用到的阶梯（帧间隔/缩放/颜色） | 输出体积占源文件');
const targets = [
  ['200 KB', 204800],
  ['1 MB', 1048576],
  ['2 MB', 2097152],
  ['5 MB', 5242880],
  ['10 MB', 10485760],
];
let hit = 0;
for (const [label, bytes] of targets) {
  const out = compressToTarget(she, bytes);
  const okHit = out.bytes.length <= bytes;
  if (okHit) hit += 1;
  const pct = ((out.bytes.length / src.length) * 100).toFixed(1);
  console.log(`${label.padEnd(7)} | ${String(bytes).padStart(8)} | ${String(out.bytes.length).padStart(12)} | ${okHit ? '是' : '否'} | step=${out.step} scale=${out.scale} colors=${out.colors} | ${pct}%`);
}
console.log('');
console.log(`五档中命中目标的：${hit}/5`);

// 再跑一个「好压」的样本：纯色块 + 少帧
function flatGif(w, h, frames) {
  const gif = GIFEncoder();
  for (let f = 0; f < frames; f += 1) {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const box = Math.abs(x - (30 + f * 10)) < 60 && Math.abs(y - h / 2) < 60;
        rgba[i] = box ? 230 : 245; rgba[i + 1] = box ? 90 : 240; rgba[i + 2] = box ? 70 : 235; rgba[i + 3] = 255;
      }
    }
    const palette = quantize(rgba, 64, { format: 'rgb565' });
    gif.writeFrame(applyPalette(rgba, palette, 'rgb565'), w, h, { palette, delay: 10 });
  }
  gif.finish();
  return gif.bytes();
}
const flat = flatGif(320, 240, 10);
const flatShe = composeFrames(decodeGif(flat));
console.log('');
console.log(`好压样本：${flatShe.width}×${flatShe.height}，${flatShe.frames.length} 帧，源 ${flat.length} 字节`);
for (const [label, bytes] of targets) {
  const out = compressToTarget(flatShe, bytes);
  console.log(`  ${label.padEnd(7)} 目标 ${bytes} → 实际 ${out.bytes.length}（${out.bytes.length <= bytes ? '达标' : '未达标'}）`);
}
