// 一次性把 7 篇文章补到 600 词以上。每篇补 2 个区块，内容互不复述。
import { readFileSync, writeFileSync } from 'node:fs';

const ADD = {
  'why-is-my-gif-so-large': [
    { h: 'A check before you change anything' },
    { p: [
      'Compare the file you have with the file you started with. If an animation has passed through a gallery app, a messenger, or a screenshot tool, it may already have been re-encoded once, and that first re-encode is often the real reason it is heavy. Compressing a copy that was already damaged just adds a second layer of loss.',
      'If you cannot find the original, note the size, make one change, and compare against that note. Without a reference point, every attempt feels like progress.',
    ] },
    { p: [
      'Finally, judge the result at the size it will be shown. A file that looks soft when zoomed to full screen is usually fine in the column it was meant for, and chasing sharpness at magnification is how people keep weight they never needed.',
    ] },
  ],
  'compress-a-gif-without-losing-visible-quality': [
    { h: 'The setting people overuse' },
    { p: [
      'Palette reduction is the first slider most tools show, so it gets used first and blamed last. On a photographic animation it produces banding in the sky and blotches in skin tones. On a flat illustration it changes nothing at all, because the palette was already tiny.',
      'Reach for it only after dimensions and frames, and only when the source is photographic. If the preview does not visibly change, the setting did nothing and you can move on without guilt.',
    ] },
    { h: 'Judge by eye, not by a benchmark' },
    { p: [
      'There is no number that means "good enough". Two animations of the same length and weight can look completely different, because one has smooth gradients and the other has flat fills. Watch your own file twice: once at full size, once at the size it will be displayed, and decide from that.',
    ] },
  ],
  'shrink-a-gif-for-chat-and-email': [
    { h: 'Sending the same animation to a group' },
    { p: [
      'A file that survives a one-to-one message can still fail in a group chat, because some clients apply a stricter ceiling when a message fans out. If a group send fails while a direct send worked, that is the cause, not a corrupted file.',
      'Test on the destination you actually care about. Sending to yourself proves the file opens; it does not prove the group will accept it.',
    ] },
    { h: 'When both routes fail' },
    { p: [
      'If the animation is refused by a mail server and mangled by a chat client, stop tuning the file. Put it on a page you control and send the address instead. That removes the ceiling entirely, and it also lets the recipient decide whether to open it.',
      'The one case where this does not help: a recipient behind a filter that blocks links. In that situation, a shorter animation is the only thing that gets through, so cut the duration rather than the quality.',
    ] },
  ],
  'reduce-gif-frame-count-and-dimensions': [
    { h: 'Keep the original until the last step' },
    { p: [
      'Every export starts from whatever you loaded. If you load the previous export and shrink again, the losses compound and the second result looks noticeably worse than the first for the same weight.',
      'Keep the source file open in another tab or folder and re-open it for each attempt. That one habit is the difference between two clean tries and five stacked ones.',
    ] },
    { h: 'Why rotation is a useful trick' },
    { p: [
      'Turning the animation a full circle and exporting forces the encoder to rebuild every frame from scratch. When a result looks half-drawn or transparent in the wrong places, that single step usually fixes it — it is a repair, not a compression setting, and it costs nothing in size.',
    ] },
  ],
  'gif-vs-webp-vs-apng': [
    { h: 'The test that settles it in a minute' },
    { p: [
      'Convert one file, send it to yourself through the channel you plan to use, and open it on a phone. Do not test by opening the local file in a browser: the browser is the most forgiving decoder you own, and it will happily display a format the destination silently converts to a still frame.',
    ] },
    { h: 'Do not convert twice' },
    { p: [
      'Each conversion is another generation of loss. Converting a GIF to WebP and back to GIF gives you a heavier file than the one you started with and visibly worse edges. Pick the format once, at the start, from the destination backwards.',
      'If you must keep both, keep the GIF as the master and generate the other format from it on demand, never the reverse.',
    ] },
  ],
  'make-a-gif-loop-smoothly': [
    { h: 'Speed changes and the seam' },
    { p: [
      'Speeding an animation up shortens every frame delay, including the one at the boundary. A loop that was seamless at normal speed can develop a stutter when doubled, because the hold that bridged the seam is now half as long.',
      'Change speed first, then look at the seam again. Fixing the seam before a speed change means fixing it twice.',
    ] },
    { h: 'Check it where it is smallest' },
    { p: [
      'A loop judged in a large preview hides timing problems: the eye has more to look at, so a small irregularity passes. Watch it in the narrowest column it will appear in, three times through, before deciding it is finished.',
    ] },
  ],
  'compress-a-gif-on-a-phone': [
    { h: 'Heat and battery are real constraints' },
    { p: [
      'Decoding a long animation for several seconds keeps the processor busy, and phones respond by throttling. A job that takes four seconds on a cool phone can take much longer on a warm one, which is why the same file behaves differently in the afternoon than in the morning.',
      'If a file fails on a phone that handled a similar one earlier, let the device cool before assuming the file is the problem.',
    ] },
    { h: 'If the browser refuses the file outright' },
    { p: [
      'Private browsing modes often cap storage and memory, and some in-app browsers disable the file picker. If nothing happens when you tap the button, the page is not broken — the container is. Open the same address in the phone\'s main browser and try there.',
      'And if the picker offers only photos, the animation may be stored as a photo library item. Save it to files first, then choose it from the files app.',
    ] },
  ],
};

let src = readFileSync('src/lib/posts.mjs', 'utf8');
let added = 0;
for (const [slug, blocks] of Object.entries(ADD)) {
  const at = src.indexOf(`slug: '${slug}'`);
  if (at < 0) { console.log('未找到', slug); continue; }
  const close = src.indexOf('\n    ],\n  },', at);
  if (close < 0) { console.log('未找到 blocks 结束', slug); continue; }
  const text = blocks
    .map((b) => (b.h ? `      { h: ${JSON.stringify(b.h)} },` : `      { p: ${JSON.stringify(b.p)} },`))
    .join('\n');
  src = src.slice(0, close) + '\n' + text + src.slice(close);
  added += 1;
}
writeFileSync('src/lib/posts.mjs', src);
console.log('已扩写', added, '篇');
