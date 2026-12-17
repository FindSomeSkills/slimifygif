#!/usr/bin/env node
// 真实浏览器回归：把两个工具页跑一遍，确认解码 → 压缩/导出 → 下载 这条链在浏览器里真的通。
//
// 为什么必须有这一层：src/lib/gifcore.js 的 11 项测试跑在 Node 里，
// 而 gifenc 的 ESM 构建与 CJS 构建 default 导出形状不同——
// Node 走 CJS 能过，Vite 打成 ESM 后 GIFEncoder 变 undefined，
// 线上表现是点了 Compress 只显示 "Compression failed on this file."
// 2026-12-09 就是这么坏的，静态检查与 Node 测试全绿。
//
// 用法：
//   node scripts/test-browser.mjs                 # 打本地 dist，起临时静态服务器
//   node scripts/test-browser.mjs --url https://slimifygif.com   # 验线上
//
// 需要一个真实 GIF 文件；默认用桌面上那只失败的样品，可用 --file 换。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DIST = path.join(ROOT, 'dist');

const args = process.argv.slice(2);
const argOf = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const REMOTE = argOf('--url', '');
const SAMPLE = argOf('--file', 'C:/Users/LIUY/Desktop/catlinedigital-potion-28114_512.gif');

// 没有样品就自己造一个，别让测试依赖某台机器上的某个文件
let file = SAMPLE;
if (!fs.existsSync(file)) {
  const { encodeGif } = await import('../src/lib/gifcore.js');
  const w = 320;
  const h = 240;
  const frames = [];
  for (let f = 0; f < 6; f += 1) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        data[i] = (x + f * 20) % 256;
        data[i + 1] = (y * 2) % 256;
        data[i + 2] = ((x ^ y) + f * 40) % 256;
        data[i + 3] = 255;
      }
    }
    frames.push({ data, delay: 8 });
  }
  file = path.join(process.env.TEMP || process.env.TMPDIR || '.', 'slimifygif-browser-fixture.gif');
  fs.writeFileSync(file, encodeGif({ width: w, height: h, frames }, 128));
  console.log(`没有指定样品，已自造：${file}`);
}
if (!fs.existsSync(file)) {
  console.error(`找不到测试用的 GIF：${file}`);
  process.exit(1);
}
const FILE_BYTES = fs.statSync(file).size;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    let rel = url.endsWith('/') ? `${url}index.html` : url;
    let file = path.join(DIST, rel);
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    if (!fs.existsSync(file) && fs.existsSync(path.join(DIST, `${rel}.html`))) file = path.join(DIST, `${rel}.html`);
    if (!fs.existsSync(file)) {
      const notFound = path.join(DIST, '404.html');
      res.writeHead(404, { 'content-type': MIME['.html'] });
      res.end(fs.existsSync(notFound) ? fs.readFileSync(notFound) : 'not found');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

let server = null;
let base = REMOTE;
if (!REMOTE) {
  const s = await serve();
  server = s.server;
  base = s.base;
  if (!fs.existsSync(DIST)) {
    console.error('dist 不存在，先跑 npm run build');
    process.exit(1);
  }
}
console.log(`目标：${base}`);
console.log(`样品：${file}（${Math.round(FILE_BYTES / 1024)} KB）\n`);

const browser = await chromium.launch({ headless: true });

async function openPage(url) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(url, { waitUntil: 'load' });
  return { page, errors };
}

// 从页面里把下载按钮指向的 blob 取出来验真
async function readDownload(page) {
  return page.evaluate(async () => {
    const a = document.querySelector('#download');
    if (!a || a.hidden || !a.href) return null;
    const buf = new Uint8Array(await (await fetch(a.href)).arrayBuffer());
    return {
      bytes: buf.length,
      name: a.download,
      magic: String.fromCharCode(buf[0], buf[1], buf[2]) + String.fromCharCode(buf[3], buf[4], buf[5]),
    };
  });
}

// ---- 1. 首页压缩 ----
try {
  const { page, errors } = await openPage(`${base}/`);
  const homeText = await page.evaluate(() => document.body.innerText);
  const cjk = homeText.match(/[\u4e00-\u9fff]+/g);
  check('首页：渲染出来的文字没有中文', !cjk, cjk ? cjk.slice(0, 3).join(' / ') : '');
  check('首页：原生 file 控件不露出来', (await page.isVisible('#file')) === false, '原生控件可见时会跟浏览器语言显示中文按钮');
  check('首页：没压缩前下载链接不露出', (await page.isVisible('#download')) === false, 'a.ghost 的 display 曾经把 hidden 顶掉过');
  const adHeights = await page.evaluate(() => [...document.querySelectorAll('.ad-slot')].map((el) => Math.round(el.getBoundingClientRect().height)));
  check('首页：广告位不占页面高度', adHeights.length === 2 && adHeights.every((h) => h === 0), JSON.stringify(adHeights));

  // 页面写着 Drop a GIF here，就得真能拖
  const b64 = fs.readFileSync(file).toString('base64');
  const dropped = await page.evaluate(async ([b64, name]) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const f = new File([bytes], name, { type: 'image/gif' });
    const dt = new DataTransfer();
    dt.items.add(f);
    const el = document.querySelector('#drop');
    el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return true;
  }, [b64, 'dropped-sample.gif']).catch(() => false);
  const droppedOk = dropped && await page.waitForFunction(() => {
    const b = document.querySelector('#run');
    return b && !b.disabled;
  }, null, { timeout: 30000 }).then(() => true).catch(() => false);
  check('首页：拖拽能载入文件', droppedOk, droppedOk ? '' : '拖进来没反应');

  await page.setInputFiles('#file', file);
  await page.waitForFunction(() => {
    const b = document.querySelector('#run');
    return b && !b.disabled;
  }, null, { timeout: 30000 });
  const metaText = (await page.textContent('#meta')) || '';
  check('首页：文件被读成 GIF', /frames/.test(metaText), metaText.trim());

  for (const [label, value, target] of [['200 KB', '204800', 200 * 1024], ['10 MB', '10485760', 10 * 1024 * 1024]]) {
    await page.selectOption('#target', value);
    await page.click('#run');
    await page.waitForFunction(() => {
      const s = document.querySelector('#status');
      const b = document.querySelector('#run');
      return s && !/Compressing/.test(s.textContent) && b && !b.disabled;
    }, null, { timeout: 60000 });
    const status = ((await page.textContent('#status')) || '').trim();
    const dl = await readDownload(page);
    const needsWork = FILE_BYTES > target;
    check(`首页：${label} 产物是真 GIF`, dl?.magic === 'GIF89a' || dl?.magic === 'GIF87a', dl ? `${dl.magic} ${dl.bytes} 字节 ${dl.name}` : '没有下载按钮');
    if (needsWork) {
      // 源文件大于目标：必须真的压下来，且绝不能比原文件大
      check(`首页：压到 ${label} 出结果`, /^Done:|^This pass could not/.test(status), status.slice(0, 90));
      if (dl) check(`首页：${label} 不超目标`, dl.bytes <= target, `${dl.bytes} ≤ ${target}`);
      if (dl) check(`首页：${label} 比源文件小`, dl.bytes < FILE_BYTES, `${dl.bytes} < ${FILE_BYTES}`);
    } else {
      // 源文件本来就小于目标：不许重编码，不许变大
      check(`首页：源文件小于 ${label} 时不重编码`, /^Already /.test(status), status.slice(0, 90));
      if (dl) check(`首页：${label} 原样返回没有变大`, dl.bytes === FILE_BYTES, `${dl.bytes} vs 源 ${FILE_BYTES}`);
    }
  }
  check('首页：浏览器控制台无报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
} catch (e) {
  check('首页：流程跑通', false, String(e).slice(0, 200));
}

// ---- 2. 编辑页导出 ----
try {
  const { page, errors } = await openPage(`${base}/gif-editor/`);
  const edText = await page.evaluate(() => document.body.innerText);
  const edCjk = edText.match(/[\u4e00-\u9fff]+/g);
  check('编辑页：渲染出来的文字没有中文', !edCjk, edCjk ? edCjk.slice(0, 3).join(' / ') : '');
  check('编辑页：原生 file 控件不露出来', (await page.isVisible('#file')) === false, '');
  await page.setInputFiles('#file', file);
  await page.waitForFunction(() => {
    const b = document.querySelector('#run');
    return b && !b.disabled;
  }, null, { timeout: 30000 });
  const idle = () => page.waitForFunction(() => {
    const s = document.querySelector('#status');
    return s && !/Rendering/.test(s.textContent);
  }, null, { timeout: 60000 });

  // 不改任何选项：应当原样返回，不重编码
  await page.click('#run');
  await idle();
  const s1 = ((await page.textContent('#status')) || '').trim();
  const d1 = await readDownload(page);
  check('编辑页：不改选项时原样返回', /^Nothing changed/.test(s1), s1.slice(0, 90));
  check('编辑页：原样返回体积不变', d1?.bytes === FILE_BYTES, d1 ? `${d1.bytes} vs 源 ${FILE_BYTES}` : '没有下载按钮');

  // 真改一项再导出
  await page.selectOption('#rotate', '90');
  await page.click('#run');
  await idle();
  const status = ((await page.textContent('#status')) || '').trim();
  const dl = await readDownload(page);
  check('编辑页：旋转后导出出结果', /^Ready:/.test(status), status.slice(0, 90));
  check('编辑页：产物是真 GIF', dl?.magic === 'GIF89a' || dl?.magic === 'GIF87a', dl ? `${dl.magic} ${dl.bytes} 字节` : '没有下载按钮');
  check('编辑页：浏览器控制台无报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
} catch (e) {
  check('编辑页：流程跑通', false, String(e).slice(0, 200));
}

// ---- 3. 结构化数据 / 更新日期 / 嵌入模式 / changelog ----
try {
  const { page, errors } = await openPage(`${base}/`);
  const ld = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)));
  const types = ld.map((x) => x['@type']).sort().join(',');
  check('首页：JSON-LD 两条（WebApplication + FAQPage）', types === 'FAQPage,WebApplication', types);
  const faq = ld.find((x) => x['@type'] === 'FAQPage');
  check('首页：FAQPage 六问', (faq?.mainEntity?.length || 0) === 6, String(faq?.mainEntity?.length));
  const visibleFaq = await page.$$eval('.faq details', (els) => els.length);
  check('首页：可见 FAQ 数 == 结构化条数', visibleFaq === (faq?.mainEntity?.length || 0), `${visibleFaq} vs ${faq?.mainEntity?.length}`);
  check('首页：有 Last updated 行', /Last updated 18 December 2026/.test(await page.textContent('body')), '');

  await page.goto(`${base}/gif-editor/`, { waitUntil: 'load' });
  const ld2 = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)));
  check('编辑页：JSON-LD 有 FAQPage（5 问）+ WebApplication', ld2.some((x) => x['@type'] === 'FAQPage' && x.mainEntity?.length === 5) && ld2.some((x) => x['@type'] === 'WebApplication'), ld2.map((x) => x['@type']).join(','));

  await page.goto(`${base}/blog/why-is-my-gif-so-large/`, { waitUntil: 'load' });
  const ld3 = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)));
  const bp = ld3.find((x) => x['@type'] === 'BlogPosting');
  check('文章页：BlogPosting 带 dateModified', !!bp && bp.dateModified === '2026-12-18' && !!bp.datePublished, bp ? `${bp.datePublished} → ${bp.dateModified}` : '缺失');

  await page.goto(`${base}/changelog/`, { waitUntil: 'load' });
  check('changelog：200 且有 H1', (await page.title()).includes('Changelog') && (await page.$$eval('h1', (x) => x.length)) === 1, await page.title());

  await page.goto(`${base}/?embed=1`, { waitUntil: 'load' });
  const emb = await page.evaluate(() => ({ head: getComputedStyle(document.querySelector('.site-head')).display, foot: getComputedStyle(document.querySelector('.site-foot')).display, tool: !!document.querySelector('section.tool') }));
  check('嵌入模式：页头页脚隐藏、工具仍在', emb.head === 'none' && emb.foot === 'none' && emb.tool, JSON.stringify(emb));

  const sm = await page.request.get(`${base}/sitemap.xml`);
  const xml = await sm.text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  check('sitemap：11 条且含 /changelog/', locs.length === 11 && locs.includes('https://slimifygif.com/changelog/'), String(locs.length));
  check('新增页面控制台无报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
} catch (e) {
  check('结构化数据/嵌入检查跑通', false, String(e).slice(0, 200));
}

await browser.close();

if (server) server.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} / ${results.length} 通过`);
if (failed.length) {
  console.log('失败项：');
  for (const f of failed) console.log(`  - ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
  process.exit(1);
}
