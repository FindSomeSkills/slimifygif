import { SITE, PAGES, SITE_UPDATED } from '../lib/site.mjs';

// 每条 URL 都带尾斜杠，不含 404。lastmod 与页面上的 Last updated 同源（site.mjs 的 SITE_UPDATED）。
export function GET() {
  const urls = PAGES.map(
    (p) =>
      `  <url>\n    <loc>${new URL(p.path, SITE.url).href}</loc>\n    <lastmod>${SITE_UPDATED}</lastmod>\n  </url>`,
  ).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
