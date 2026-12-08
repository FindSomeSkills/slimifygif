// 第二轮补字：把仍低于 600 的 6 篇各补一段（内容互不复述）。
import { readFileSync, writeFileSync } from 'node:fs';

const ADD = {
  'compress-a-gif-without-losing-visible-quality': 'Test on the device that will display it. A file that looks clean on a large desktop monitor can band visibly on a phone with a different colour profile, and the phone is where most animations are actually watched. Two minutes on the real target beats ten guesses on the wrong screen.',
  'shrink-a-gif-for-chat-and-email': 'If you have a batch to send, do one first and wait for it to arrive before starting the rest. The first result tells you whether the ceiling you assumed is right; discovering it after five files means redoing five files with the same wrong setting.',
  'reduce-gif-frame-count-and-dimensions': 'After thinning, check the delays rather than only the pictures. Some tools rebuild the timing from the new frame count, which makes the animation play faster than the original. If the motion suddenly feels hurried, the delay was recalculated and needs setting back by hand.',
  'gif-vs-webp-vs-apng': 'Transparency is where the three formats differ most in practice. GIF transparency is a single bit, so an edge either exists or does not, and it fringes against any background that is not the one it was exported for. If your animation sits on a coloured card, that fringe is the first thing a reader notices.',
  'make-a-gif-loop-smoothly': 'Decide whether the hold belongs at the start or the end. Both can look correct in a preview and completely different in a chat list, where the first frame is the thumbnail. Put the hold where the thumbnail is least misleading, then check the seam again.',
  'compress-a-gif-on-a-phone': 'Share from the page, not from the gallery. Once the export lands in your downloads, opening it and re-sharing through the photo picker can hand the destination a re-encoded copy — the same trap as before, one step later in the process.',
};

let src = readFileSync('src/lib/posts.mjs', 'utf8');
let n = 0;
for (const [slug, para] of Object.entries(ADD)) {
  const at = src.indexOf(`slug: '${slug}'`);
  if (at < 0) { console.log('未找到', slug); continue; }
  const close = src.indexOf('\n    ],\n  },', at);
  if (close < 0) { console.log('未找到结束', slug); continue; }
  src = src.slice(0, close) + `\n      { p: [${JSON.stringify(para)}] },` + src.slice(close);
  n += 1;
}
writeFileSync('src/lib/posts.mjs', src);
console.log('第二轮补了', n, '篇');
