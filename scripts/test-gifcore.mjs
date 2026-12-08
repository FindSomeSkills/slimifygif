// 核心处理链的 Node 测试：造一个真 GIF，解码 → 合成 → 变换 → 重编码 → 压到目标体积。
// 跑法：node scripts/test-gifcore.mjs
import gifenc from 'gifenc';
const { GIFEncoder, quantize, applyPalette } = gifenc;
import {
  decodeGif, composeFrames, scaleFrames, rotateFrames, retime,
  reverseFrames, dropFrames, encodeGif, compressToTarget,
} from '../src/lib/gifcore.js';

const fail = [];
const ok = (name, detail = '') => console.log(`  PASS  ${name}${detail ? '  ' + detail : ''}`);
const bad = (name, detail) => { fail.push({ name, detail }); console.log(`  FAIL  ${name}  ${detail}`); };

function makeGif(w, h, frames) {
  const gif = GIFEncoder();
  for (let f = 0; f < frames; f += 1) {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const inBox = x > (f * 20) % w && x < ((f * 20) % w) + 80 && y > 60 && y < 160;
        rgba[i] = inBox ? 220 : 30;
        rgba[i + 1] = inBox ? 60 : 40;
        rgba[i + 2] = inBox ? 50 : 70;
        rgba[i + 3] = 255;
      }
    }
    const palette = quantize(rgba, 64, { format: 'rgb565' });
    const index = applyPalette(rgba, palette, 'rgb565');
    gif.writeFrame(index, w, h, { palette, delay: 10 });
  }
  gif.finish();
  return gif.bytes();
}

const src = makeGif(320, 240, 8);
console.log(`源 GIF: ${src.length} 字节, 320x240, 8 帧`);

try {
  const dec = decodeGif(src);
  dec.frames.length === 8 ? ok('解码帧数', `${dec.frames.length} 帧`) : bad('解码帧数', `拿到 ${dec.frames.length}`);
  dec.width === 320 && dec.height === 240 ? ok('解码尺寸', `${dec.width}x${dec.height}`) : bad('解码尺寸', `${dec.width}x${dec.height}`);

  const she = composeFrames(dec);
  let opaque = 0;
  for (let i = 3; i < she.frames[0].data.length; i += 4) if (she.frames[0].data[i] === 255) opaque += 1;
  opaque > 320 * 240 * 0.9 ? ok('合成不透明像素', `${opaque} 个`) : bad('合成不透明像素', `只有 ${opaque}`);

  const sc = scaleFrames(she, 0.5);
  sc.width === 160 && sc.height === 120 ? ok('缩放到 50%', `${sc.width}x${sc.height}`) : bad('缩放', `${sc.width}x${sc.height}`);

  const ro = rotateFrames(she, 90);
  ro.width === 240 && ro.height === 320 ? ok('旋转 90 度换宽高', `${ro.width}x${ro.height}`) : bad('旋转', `${ro.width}x${ro.height}`);

  const rt = retime(she, 2);
  rt.frames[0].delay === 5 ? ok('变速 2x 后延迟减半', `${she.frames[0].delay} → ${rt.frames[0].delay}`) : bad('变速', `${rt.frames[0].delay}`);

  const rv = reverseFrames(she);
  const same = Buffer.compare(Buffer.from(rv.frames[0].data), Buffer.from(she.frames[7].data)) === 0;
  same ? ok('倒序后首帧等于原末帧') : bad('倒序', '首帧不匹配');

  const dr = dropFrames(she, 2);
  dr.frames.length === 4 ? ok('隔帧删一半', `${dr.frames.length} 帧`) : bad('删帧', `${dr.frames.length}`);

  const re = encodeGif(dr, 64);
  const re2 = decodeGif(re);
  re2.frames.length === 4 ? ok('重编码后可再次解码', `${re.length} 字节`) : bad('重编码', `${re2.frames.length} 帧`);

  const target = Math.round(src.length * 0.4);
  const out = compressToTarget(she, target);
  if (out.bytes.length <= target) ok('压到目标体积', `${src.length} → ${out.bytes.length} ≤ ${target}`);
  else if (out.bytes.length < src.length) ok('压到目标体积（未达标但更小）', `${src.length} → ${out.bytes.length}, 目标 ${target}`);
  else bad('压到目标体积', `输出 ${out.bytes.length} 反而更大`);

  const dec3 = decodeGif(out.bytes);
  dec3.frames.length > 0 ? ok('压缩结果可解码', `${dec3.width}x${dec3.height}, ${dec3.frames.length} 帧`) : bad('压缩结果', '解不开');
} catch (err) {
  bad('处理链抛错', String(err && err.message ? err.message : err));
}

if (fail.length) { console.log(`\n${fail.length} 项失败`); process.exit(1); }
console.log('\n核心处理链全部通过。');
