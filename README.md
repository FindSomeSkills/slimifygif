# slimifygif

Two GIF tools that run entirely in the browser.

- **<https://slimifygif.com/>** — compress a GIF to a target size (200 KB / 1 MB / 2 MB / 5 MB / 10 MB). It steps down frames, then resolution, then palette until the file fits.
- **<https://slimifygif.com/gif-editor/>** — rotate, retime, reverse and thin frames of a GIF you already have, then export.

No upload, no account, no server-side processing. The file is read with `File.arrayBuffer()` and every pixel operation happens in the tab.

## What's new

Last updated: 2026-12-22 (latest site change: 2026-12-18)

- 18 December 2026 — FAQ, Web application and Blog posting structured data; a changelog page and a "Last updated" date on every page; PNG icons; an embed mode (`?embed=1`) that loads a tool page without the site header and footer. The About page now correctly says the site launched with ten pages.
- 12 December 2026 — Search Console: all ten pages indexed.
- 9 December 2026 — site launched with two tools and ten pages; compression fixed.

Full dated record: <https://slimifygif.com/changelog/>

## How the compression works

`src/lib/gifcore.js` is a pure module — no DOM, no canvas — so it can be unit-tested in Node:

1. `gifuct-js` decodes the blocks.
2. `composeFrames()` applies each frame's disposal method and pastes the partial patches onto a full RGBA canvas, so every frame is a complete image.
3. If the source already fits the target, the original bytes are returned untouched — re-encoding a 306 KB file to satisfy a 10 MB ceiling would only make it bigger.

4. `compressToTarget()` tries a fixed ladder — keep all frames at 256 colours, then 128, then drop every other frame, then scale to 0.75 / 0.6 / 0.5 / 0.4 / 0.25 — and stops at the first result that fits the target.

## One trap worth writing down

`gifenc@1.0.3` ships two builds that disagree about the default export:

| build | default export |
|---|---|
| `dist/gifenc.js` (CJS) | the namespace object `{ GIFEncoder, quantize, applyPalette, … }` |
| `dist/gifenc.esm.js` (ESM) | `GIFEncoder` itself |

So `import gifenc from 'gifenc'` followed by destructuring works in Node (which resolves the CJS file) and silently produces `undefined` in a Vite bundle (which resolves the ESM file). The failure mode is a button that only ever says "Compression failed". We now take the namespace and accept either shape:

```js
import * as gifencNs from 'gifenc';
const pick = (name) => gifencNs[name] ?? gifencNs.default?.[name];
```

That is also why this repo has a real-browser test: unit tests in Node could not catch it.

## Stack

Astro static build, deployed to Cloudflare Pages.

```bash
npm install
npm run verify       # 44 static checks on the built HTML
npm test             # 11 tests on the GIF core
npm run test:browser # 29 Playwright checks on both tool pages
npm run deploy       # runs all three, then uploads dist
```

## License

MIT for the code in this repository.
