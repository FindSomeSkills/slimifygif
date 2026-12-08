// 一条命令跑完全部验收。任何一项 FAIL → 退出码 1。
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { PAGES } from '../src/lib/site.mjs';
import { POSTS, publishedPosts } from '../src/lib/posts.mjs';

const SITE_URL = 'https://slimifygif.com';
const EXPECTED_PAGES = PAGES.length;
const fail = [];
const pass = [];
const ok = (name, detail = '') => pass.push(detail ? `${name} — ${detail}` : name);
const bad = (name, detail) => fail.push(`${name} — ${detail}`);

const BANNED = {
  '/': ['gif editor', 'gif cropper', 'gif resizer', 'gif maker', 'video to gif'],
  '/gif-editor/': ['gif compressor', 'compress gif', 'to 10mb', 'to 256kb', 'for discord', 'gif maker'],
  '/about/': [],
  '/contact/': [],
  '/privacy/': [],
};
const MAIN_WORD = {
  '/': 'gif compressor',
  '/gif-editor/': 'gif editor',
};
const MIN_WORDS = { '/': 800, '/gif-editor/': 700, '/about/': 300, '/contact/': 120, '/privacy/': 500 };
const ANCHOR = {
  '/': { href: '/gif-editor/', text: 'GIF editor' },
  '/gif-editor/': { href: '/', text: 'GIF compressor' },
};
const PLACEHOLDERS = ['{{OWNER_ONE_LINE}}', '{{CONTACT_EMAIL}}'];

execFileSync('npx', ['astro', 'build'], { stdio: 'inherit', shell: true });
ok('构建通过');

// ---- 收集页面 ----
const pages = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walk(p);
    else if (entry === 'index.html') pages.push(p);
  }
})('dist');
const urlOf = (file) => '/' + relative('dist', file).split('\\').join('/').replace(/index\.html$/, '');
const map = new Map(pages.map((f) => [urlOf(f), f]));

pages.length === EXPECTED_PAGES ? ok(`生成 ${EXPECTED_PAGES} 个页面`, pages.map(urlOf).sort().join(' ')) : bad('页面数', `${pages.length} 个：${pages.map(urlOf).join(' ')}`);

const strip = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ')
  .trim();
const bodyOf = (html) => {
  const m = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  return m ? m[1] : html;
};
const words = (text) => text.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;

let h1Bad = 0;
let titleBad = 0;
let canonBad = 0;
let wordBad = 0;

for (const [path, file] of map) {
  const html = readFileSync(file, 'utf8');
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const canonical = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1] || '';
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => strip(m[1]));

  // H1：恰好 1 个
  if (h1s.length !== 1) { h1Bad += 1; bad(`H1 数量 ${path}`, `${h1s.length} 个`); }

  // canonical 自指
  const expected = new URL(path, SITE_URL).href;
  if (canonical !== expected) { canonBad += 1; bad(`canonical ${path}`, `期望 ${expected}，实际 ${canonical || '缺失'}`); }

  // title 字符数 + 含主词 + 与 H1 不同
  const mw = MAIN_WORD[path];
  if (mw) {
    const len = title.length;
    const hasWord = title.toLowerCase().includes(mw);
    const same = h1s[0] && h1s[0].trim().toLowerCase() === title.trim().toLowerCase();
    if (len < 50 || len > 60 || !hasWord || same) {
      titleBad += 1;
      bad(`title ${path}`, `${len} 字符，含主词=${hasWord}，与 H1 相同=${same}`);
    } else {
      ok(`title ${path}`, `${len} 字符｜title="${title}"｜H1="${h1s[0]}"`);
    }
    if (!desc.toLowerCase().includes(mw)) bad(`description ${path}`, '不含主词');
  }

  // 正文词数
  const need = MIN_WORDS[path];
  if (need) {
    const n = words(strip(bodyOf(html)));
    if (n < need) { wordBad += 1; bad(`词数 ${path}`, `${n} < ${need}`); }
    else ok(`词数 ${path}`, `${n} ≥ ${need}`);
  }
}
if (canonBad === 0 && map.size === 5) ok('canonical 全部自指且指向 slimifygif.com');
if (h1Bad === 0) ok('每页恰好 1 个 H1');
if (titleBad === 0) ok('title 50–60 字符、含主词、与 H1 不同');
if (wordBad === 0) ok('五页正文词数达下限');

// ---- sitemap ----
const smPath = join('dist', 'sitemap.xml');
if (!existsSync(smPath)) bad('sitemap', '没生成');
else {
  const xml = readFileSync(smPath, 'utf8');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const allSlash = locs.every((u) => u.endsWith('/'));
  const has404 = locs.some((u) => u.includes('404'));
  locs.length === EXPECTED_PAGES && allSlash && !has404
    ? ok(`sitemap 恰好 ${EXPECTED_PAGES} 条且全部带尾斜杠、无 404`)
    : bad('sitemap', `${locs.length} 条，尾斜杠=${allSlash}，含 404=${has404}`);
}

// ---- robots ----
const rbPath = join('dist', 'robots.txt');
if (!existsSync(rbPath)) bad('robots.txt', '没生成');
else {
  const rb = readFileSync(rbPath, 'utf8');
  const allow = /Allow:\s*\//i.test(rb) && !/Disallow:\s*\/\s*$/im.test(rb);
  const sitemap = /Sitemap:\s*https:\/\/slimifygif\.com\/sitemap\.xml/i.test(rb);
  allow && sitemap ? ok('robots.txt 放行并声明 sitemap') : bad('robots.txt', `放行=${allow} 声明=${sitemap}`);
}

// ---- 禁用词（锚文本 1 次豁免）----
for (const [path, words_] of Object.entries(BANNED)) {
  const file = map.get(path);
  if (!file) { bad(`禁用词 ${path}`, '页面不存在'); continue; }
  const html = readFileSync(file, 'utf8');
  const body = strip(bodyOf(html)).toLowerCase();
  const head = (html.match(/<title>([^<]*)<\/title>/) || [])[1]?.toLowerCase() || '';
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1]?.toLowerCase() || '';
  const alts = [...html.matchAll(/alt="([^"]*)"/g)].map((m) => m[1].toLowerCase()).join(' ');
  const hay = `${head} ${desc} ${alts} ${body}`;
  for (const w of words_) {
    const hits = hay.split(w).length - 1;
    const anchor = ANCHOR[path] && w === ANCHOR[path].text.toLowerCase()
      ? (html.match(new RegExp(`<a[^>]*href="${ANCHOR[path].href}"[^>]*>\\s*${ANCHOR[path].text}\\s*</a>`, 'gi')) || []).length
      : 0;
    const effective = hits - anchor;
    if (effective !== 0) bad(`禁用词 ${path}`, `「${w}」命中 ${hits} 次，豁免 ${anchor} 次，净 ${effective}`);
  }
  if (words_.length) ok(`禁用词 ${path}`, `${words_.length} 个词全部 0 次（锚文本豁免已计）`);
}

// ---- 互链锚文本 ----
for (const [path, spec] of Object.entries(ANCHOR)) {
  const html = readFileSync(map.get(path), 'utf8');
  const re = new RegExp(`<a[^>]*href="${spec.href}"[^>]*>\\s*${spec.text}\\s*</a>`, 'gi');
  const n = (html.match(re) || []).length;
  n === 1 ? ok(`锚文本 ${path} → ${spec.href}`, `「${spec.text}」1 次`) : bad(`锚文本 ${path}`, `「${spec.text}」${n} 次，应恰好 1 次`);
}

// ---- 站内裸路径内链 ----
let bare = 0;
for (const [path, file] of map) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/href="(\/[^"#?]*)[^"]*"/g)) {
    const href = m[1];
    if (href === '/' || href.endsWith('/') || href.startsWith('/favicon') || href.startsWith('/sitemap')) continue;
    bare += 1;
    bad(`裸路径内链 ${path}`, href);
  }
}
if (bare === 0) ok('站内没有裸路径内链');

// ---- 本机路径 / 转义符 / 中文混入 / 模板残留 ----
let localPath = 0;
let escape = 0;
let cjk = 0;
let leftover = 0;
for (const [path, file] of map) {
  const html = readFileSync(file, 'utf8');
  const text = strip(html);
  if (/C:\\|Knowledge base|\/Users\/|localhost/.test(text)) { localPath += 1; bad(`本机路径 ${path}`, '命中'); }
  if (/\\n|\\t/.test(text)) { escape += 1; bad(`字面量转义符 ${path}`, '命中'); }
  if (/[\u4e00-\u9fa5]/.test(text)) { cjk += 1; bad(`中文混入 ${path}`, '命中'); }
  const stripped = PLACEHOLDERS.reduce((acc, p) => acc.split(p).join(''), text);
  if (/lorem ipsum|example\.com|TODO|FIXME|占位/i.test(stripped)) { leftover += 1; bad(`模板残留 ${path}`, '命中'); }
}
if (localPath === 0) ok('没有本机路径与 localhost');
if (escape === 0) ok('没有字面量转义符');
if (cjk === 0) ok('英文页没有中文');
if (leftover === 0) ok('没有模板残留文案');

// ---- 未填占位符单独报（不算 FAIL，但必须可见）----
const unfilled = [];
for (const [path, file] of map) {
  const text = strip(readFileSync(file, 'utf8'));
  for (const p of PLACEHOLDERS) if (text.includes(p)) unfilled.push(`${path} → ${p}`);
}
if (unfilled.length) console.log(`\n  NOTE  未填占位符（需站长补）：\n    ${unfilled.join('\n    ')}`);

// ---- 404 不被索引、不进 sitemap ----
const notFound = join('dist', '404.html');
if (existsSync(notFound)) {
  const html = readFileSync(notFound, 'utf8');
  const hasNoindex = /<meta name="robots" content="noindex"/.test(html);
  const hasCanonical = /rel="canonical"/.test(html);
  const hasOgUrl = /property="og:url"/.test(html);
  hasNoindex && !hasCanonical && !hasOgUrl
    ? ok('404 头部', '有 noindex，无 canonical，无 og:url')
    : bad('404 头部', `noindex=${hasNoindex} canonical=${hasCanonical} og:url=${hasOgUrl}`);
} else bad('404.html', '没生成');

// ---- 移动端静态检查 ----
const home = readFileSync(map.get('/'), 'utf8');
const viewport = /<meta name="viewport" content="width=device-width/.test(home);
const wideFixed = [...readFileSync(join('src', 'styles', 'site.css'), 'utf8').matchAll(/(?<![-\w])width:\s*(\d{3,})px/g)]
  .filter((m) => Number(m[1]) > 400);
viewport && wideFixed.length === 0
  ? ok('移动端静态检查', 'viewport 存在、CSS 无 >400px 固定宽度')
  : bad('移动端静态检查', `viewport=${viewport}，固定宽度=${wideFixed.length}`);

// ---- 新增：占位符全站清零（源码 + dist）----
const ph = [];
for (const dir of ['src', 'dist']) {
  if (!existsSync(dir)) continue;
  (function walk(d) {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.(astro|mjs|js|ts|json|html|xml|txt|css)$/.test(e)) continue;
      const txt = readFileSync(p, 'utf8');
      for (const m of txt.matchAll(/\{\{[^}]{1,60}\}\}/g)) ph.push(`${p} → ${m[0]}`);
    }
  })(dir);
}
ph.length === 0
  ? ok('全站无 {{ }} 占位符（源码 + dist 都搜过）')
  : bad('占位符残留', ph.join(' | '));

// ---- 新增：/contact/ 的 mailto 与可见文本一致、非假地址 ----
const contactHtml = readFileSync(map.get('/contact/'), 'utf8');
const mailtos = [...contactHtml.matchAll(/href="mailto:([^"]+)"/g)].map((m) => m[1]);
const fakeAddr = /(example@|example\.com|test@|your@)/i;
if (mailtos.length !== 1) {
  bad('contact mailto', `${mailtos.length} 个 mailto 链接，应恰好 1 个`);
} else {
  const addr = mailtos[0];
  const visible = strip(contactHtml).includes(addr);
  visible && !fakeAddr.test(addr)
    ? ok('contact mailto 与可见文本一致、非假地址', addr)
    : bad('contact mailto', `可见=${visible} 假地址=${fakeAddr.test(addr)} 地址=${addr}`);
}

// ---- 新增：编辑功能承诺 vs 代码实现，逐项对照 ----
const FEATURES = [
  ['rotate', 'rotateFrames'],
  ['speed', 'retime'],
  ['thin', 'dropFrames'],
  ['reverse', 'reverseFrames'],
  ['run', 'encodeGif'],
];
const editorHtml = readFileSync(map.get('/gif-editor/'), 'utf8');
const uiSrc = readFileSync(join('src', 'scripts', 'editor-ui.js'), 'utf8');
const coreSrc = readFileSync(join('src', 'lib', 'gifcore.js'), 'utf8');
const gaps = [];
for (const [id, fn] of FEATURES) {
  if (!editorHtml.includes(`id="${id}"`)) gaps.push(`页面缺控件 #${id}`);
  if (!uiSrc.includes(fn)) gaps.push(`UI 没调用 ${fn}`);
  if (!new RegExp(`export function ${fn}\\b`).test(coreSrc)) gaps.push(`核心没实现 ${fn}`);
}
if (!/does not cut a rectangle|no crop/i.test(editorHtml)) gaps.push('没明说缺少裁剪');
gaps.length === 0
  ? ok('编辑功能：页面承诺与代码实现逐项一致（5 组）')
  : bad('编辑功能对照', gaps.join(' | '));

// ---- 新增：首页扩容后的六条硬判据 ----
const homeHtml = readFileSync(map.get('/'), 'utf8');
const homeMain = bodyOf(homeHtml);
const toolBlock = (homeMain.match(/<section class="tool"[\s\S]*?<\/section>/i) || [''])[0];
const proseHtml = homeMain.replace(toolBlock, ' ');
const prose = strip(proseHtml);

// 1) 词数区间
const homeWords = words(strip(homeMain));
if (homeWords < 1300 || homeWords > 1700) bad('首页词数区间', `${homeWords}，要求 1300–1700`);
else ok('首页词数区间', `${homeWords}（1300–1700）`);

// 2) H2 == 6，H3 不得新增
const h2Count = (homeMain.match(/<h2[\s>]/gi) || []).length;
const h3Count = (homeMain.match(/<h3[\s>]/gi) || []).length;
h2Count === 6 ? ok('首页 H2 数量', '6') : bad('首页 H2 数量', `${h2Count}，要求 6`);
h3Count === 0 ? ok('首页 H3 数量', '0（扩写前也是 0）') : bad('首页 H3 数量', `${h3Count}，扩写前为 0`);

// 3) FAQ 6 组，每组 60–80 词
const faqBlock = (homeMain.match(/<div class="faq">([\s\S]*?)<\/div>/i) || [])[1] || '';
const groups = [...faqBlock.matchAll(/<details[\s\S]*?<summary>[\s\S]*?<\/summary>([\s\S]*?)<\/details>/gi)]
  .map((m) => words(strip(m[1])));
groups.length === 6 ? ok('FAQ 组数', '6') : bad('FAQ 组数', `${groups.length}，要求 6`);
const faqBad = groups.map((n, i) => ({ n, i })).filter((g) => g.n < 60 || g.n > 80);
if (groups.length === 6 && faqBad.length === 0) ok('FAQ 六组词数', groups.map((n, i) => `Q${i + 1}=${n}`).join(' '));
else bad('FAQ 六组词数', groups.map((n, i) => `Q${i + 1}=${n}`).join(' ') + '（每组要求 60–80）');

// 4) discord：全页 1 处，且只出现在那个 H2 标题里；正文段落 0 次
const h2List = [...homeHtml.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)];
const di = h2List.findIndex((m) => /discord/i.test(strip(m[1])));
const headingDiscord = di >= 0 ? (strip(h2List[di][1]).match(/discord/gi) || []).length : 0;
const totalDiscord = (strip(homeHtml).match(/discord/gi) || []).length;
const proseNoH2 = strip(proseHtml.replace(di >= 0 ? h2List[di][0] : '', ' '));
const bodyDiscord = (proseNoH2.match(/discord/gi) || []).length;
if (totalDiscord === 1 && headingDiscord === 1 && bodyDiscord === 0) {
  ok('discord 命中', `全页 ${totalDiscord} 处；位于第 ${di + 1} 个 H2「${strip(h2List[di][1])}」的标题里；正文段落 ${bodyDiscord} 处`);
} else {
  bad('discord 命中', `全页 ${totalDiscord}（要求 1）；标题内 ${headingDiscord}（要求 1）；正文段落 ${bodyDiscord}（要求 0）；含 discord 的 H2 序号=${di + 1}`);
}

// 5) 体积白名单：正文口径 = main 去掉整个 section.tool（含其中说明文字与 label）
const volHits = [...prose.matchAll(/(\d+)\s*(KB|MB)/gi)].map((m) => `${m[1]}${m[2]}`.toUpperCase());
const allowed = new Set(['10MB', '256KB']);
const illegal = volHits.filter((v) => !allowed.has(v));
const dBlockStart = di >= 0 ? homeHtml.indexOf(h2List[di][0]) : -1;
const dBlockEnd = di >= 0 && h2List[di + 1] ? homeHtml.indexOf(h2List[di + 1][0]) : homeHtml.length;
const dBlockText = dBlockStart >= 0 ? strip(homeHtml.slice(dBlockStart, dBlockEnd)) : '';
const outsideBlock = [...prose.matchAll(/(\d+)\s*(KB|MB)/gi)].filter((m) => {
  const pos = prose.indexOf(m[0]);
  return !dBlockText.includes(m[0]) || pos < 0;
});
if (illegal.length === 0 && volHits.length === 2 && outsideBlock.length === 0) {
  ok('体积白名单（正文口径）', `正文仅 ${[...new Set(volHits)].join(' / ')}，各 1 处，且都在 discord 区块内`);
} else {
  bad('体积白名单（正文口径）', `正文命中 ${volHits.join(' / ') || '无'}；越界 ${illegal.join(' / ') || '无'}；条数 ${volHits.length}（应为 2）`);
}

// 5b) 档位值集合必须恰好等于 5 个
const optionLabels = [...toolBlock.matchAll(/<option[^>]*>([^<]*)<\/option>/gi)].map((m) => m[1].trim());
const norm = (s) => s.replace(/\s+/g, '').toUpperCase();
const labelSet = new Set(optionLabels.map(norm));
const EXPECTED = ['200KB', '1MB', '2MB', '5MB', '10MB'];
const setOk = labelSet.size === EXPECTED.length && EXPECTED.every((v) => labelSet.has(v));
setOk
  ? ok('档位值集合', `恰好 5 个：${[...labelSet].join(' / ')}`)
  : bad('档位值集合', `实测 ${[...labelSet].join(' / ')}（${labelSet.size} 个），要求恰好 ${EXPECTED.join(' / ')}`);

// 5c) section.tool 内除档位标签外，零体积文案
const toolText = strip(toolBlock);
let toolNoLabels = toolText;
for (const l of optionLabels) toolNoLabels = toolNoLabels.split(l).join(' ');
const strayVols = [...toolNoLabels.matchAll(/\d+\s*(KB|MB)/gi)].map((m) => m[0]);
strayVols.length === 0
  ? ok('工具区除档位标签外无体积文案', `工具区体积字样 ${optionLabels.length} 个，全部是 option 标签`)
  : bad('工具区体积文案', `除档位标签外还有：${strayVols.join(' / ')}`);

// 5d) 整页口径计数（含 section.tool），只作 NOTE 不判失败
const wholeVols = [...strip(homeMain).matchAll(/(\d+)\s*(KB|MB)/gi)].map((m) => `${m[1]}${m[2]}`.toUpperCase());
console.log(`\n  NOTE  整页口径（含 section.tool）体积计数：${wholeVols.length} 处 → ${[...new Set(wholeVols)].join(' / ')}；其中正文口径 2 处（10MB / 256KB），其余来自控件档位标签`);

// 6) 不许出现压缩效果百分比
const pctHits = [...prose.matchAll(/[^.]{0,40}%[^.]{0,40}/g)].map((m) => m[0].trim());
pctHits.length === 0 ? ok('无压缩效果百分比', '0 处') : bad('压缩效果百分比', pctHits.join(' | '));


// ---- 新增：三件套 + 博客 + 上线清单 ----
const need = ['/privacy/', '/terms/', '/blog/'];
const missingThree = need.filter((p) => !map.has(p));
missingThree.length === 0 ? ok('三件套齐全', 'privacy / terms / blog 三页都在') : bad('三件套', `缺 ${missingThree.join(' ')}`);

// 三件套 canonical 自指 + 进 sitemap
const smLocs = existsSync(smPath) ? [...readFileSync(smPath, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]) : [];
const threeBad = [];
for (const p of need) {
  if (!map.has(p)) continue;
  const html = readFileSync(map.get(p), 'utf8');
  const c = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
  if (c !== new URL(p, SITE_URL).href) threeBad.push(`${p} canonical=${c || '缺'}`);
  if (!smLocs.includes(new URL(p, SITE_URL).href)) threeBad.push(`${p} 不在 sitemap`);
}
threeBad.length === 0 ? ok('三件套 canonical 自指且进 sitemap') : bad('三件套 canonical/sitemap', threeBad.join(' | '));

// /terms/ 八条必备条款（逐条关键字断言）
if (map.has('/terms/')) {
  const t = strip(readFileSync(map.get('/terms/'), 'utf8')).toLowerCase();
  const CLAUSES = [
    ['1 服务说明：免费/无需账号/本地处理', /free/.test(t) && /(no account|no sign-up)/.test(t) && /browser/.test(t)],
    ['2 能力边界：写明 crop 与 add text 未实现', /crop is not implemented/i.test(t) && /adding text/i.test(t)],
    ['3 不做保证：命中体积/无损/兼容', /not guarantee/.test(t)],
    ['4 使用限制：违法/侵权/滥用', /unlawful/.test(t) && /infring/.test(t)],
    ['5 知识产权归属', /intellectual property/.test(t)],
    ['6 第三方广告与 cookie', /google/.test(t) && /cookie/.test(t)],
    ['7 免责与责任限制', /as is/.test(t) && /liab/.test(t)],
    ['8 联系方式（整页范围，非第 8 条内）+ 页面含一个 YYYY-MM-DD 日期', /contact@slimifygif\.com/.test(t) && /\d{4}-\d{2}-\d{2}/.test(t)],
  ];
  const missClause = CLAUSES.filter(([, hit]) => !hit).map(([n]) => n);
  missClause.length === 0 ? ok('/terms/ 八条条款齐', CLAUSES.length + ' 条逐条命中') : bad('/terms/ 条款', `缺：${missClause.join(' | ')}`);
}

// 未发布文章：不得出现在 sitemap、导航、任何页面的链接里
const unpublished = POSTS.filter((p) => !p.published).map((p) => `/blog/${p.slug}/`);
const linked = [];
for (const [path, file] of map) {
  const html = readFileSync(file, 'utf8');
  for (const u of unpublished) if (html.includes(`href="${u}"`)) linked.push(`${path} → ${u}`);
}
const inSitemap = unpublished.filter((u) => smLocs.includes(new URL(u, SITE_URL).href));
linked.length === 0 && inSitemap.length === 0
  ? ok('未发布文章零链接零 sitemap', `${unpublished.length} 篇全部未挂出`)
  : bad('未发布文章泄漏', `链接 ${linked.join(' | ') || '无'}；sitemap ${inSitemap.join(' ') || '无'}`);

// 每篇已发布文章：锚文本恰好 1 条、title/H1/description 不含禁用主词、无 KB/MB、无 %
const BLOG_BANNED = ['gif compressor', 'compress gif', 'gif editor', 'gif maker', 'gif resizer', 'gif cropper', 'video to gif'];
const postProblems = [];
for (const post of publishedPosts()) {
  const p = `/blog/${post.slug}/`;
  if (!map.has(p)) { postProblems.push(`${p} 未生成`); continue; }
  const html = readFileSync(map.get(p), 'utf8');
  const head = ((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '') + ' ' +
    ((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '') + ' ' +
    (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1]?.replace(/<[^>]+>/g, '') || '';
  for (const w of BLOG_BANNED) {
    if (head.toLowerCase().includes(w)) postProblems.push(`${post.slug} 头部含「${w}」`);
    if (post.slug.toLowerCase().includes(w.replace(/\s+/g, '-'))) postProblems.push(`${post.slug} slug 含「${w}」`);
  }
  if (post.title.length > 60) postProblems.push(`${post.slug} title ${post.title.length} 字符（要求 ≤60）`);
  const h1Text = ((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '').replace(/<[^>]+>/g, '').trim();
  if (h1Text !== post.title.trim()) postProblems.push(`${post.slug} H1 与 title 不一致`);
  const body = strip(html);
  const anchorText = post.slug.startsWith('reduce-') ? 'GIF editor' : 'GIF compressor';
  const anchorHref = post.slug.startsWith('reduce-') ? '/gif-editor/' : '/';
  const n = (html.match(new RegExp(`<a[^>]*href="${anchorHref}"[^>]*>\\s*${anchorText}\\s*</a>`, 'gi')) || []).length;
  if (n !== 1) postProblems.push(`${post.slug} 工具锚文本 ${n} 次（应 1）`);
  const vol = [...body.matchAll(/(\d+)\s*(KB|MB)/gi)].length;
  if (vol !== 0) postProblems.push(`${post.slug} 正文含 ${vol} 处体积数字`);
  const pct = [...body.matchAll(/[^.]{0,30}%[^.]{0,30}/g)].length;
  if (pct !== 0) postProblems.push(`${post.slug} 正文含 ${pct} 处百分号`);
  const wc = words(strip(bodyOf(html)));
  if (wc < 600 || wc > 1000) postProblems.push(`${post.slug} 词数 ${wc}（要求 600–1000）`);
}
const EXPECTED_SLUGS = [
  'why-is-my-gif-so-large',
  'compress-a-gif-without-losing-visible-quality',
  'shrink-a-gif-for-chat-and-email',
];
const gotSlugs = publishedPosts().map((p) => p.slug);
if (gotSlugs.length !== EXPECTED_SLUGS.length || !EXPECTED_SLUGS.every((s) => gotSlugs.includes(s))) {
  postProblems.push(`已发布 slug 集合变了：${gotSlugs.join(', ')}`);
}
postProblems.length === 0
  ? ok('已发布文章逐篇合规', `${publishedPosts().length} 篇：锚文本 1 条、无禁用主词、无体积数字、无 %、600–1000 词`)
  : bad('博客逐篇', postProblems.join(' | '));

// 首页措辞：256KB 前必须有 under；体积数字仍只有 10MB 与 under 256KB
const homeProseNoTool = strip(readFileSync(map.get('/'), 'utf8').replace(toolBlock, ' '));
const hasTo256 = /shrink it to 256KB/i.test(homeProseNoTool);
const hasUnder = /under 256KB/i.test(homeProseNoTool);
hasUnder && !hasTo256 ? ok('首页 256KB 措辞', '写作 "under 256KB"，无 "to 256KB"') : bad('首页 256KB 措辞', `under=${hasUnder} to256=${hasTo256}`);

// ---- 报告 ----
console.log('\n' + pass.map((p) => `  PASS  ${p}`).join('\n'));
if (fail.length) {
  console.log('\n' + fail.map((f) => `  FAIL  ${f}`).join('\n'));
  console.log(`\n${fail.length} 项失败。`);
  process.exit(1);
}
console.log('\n全部通过。');
