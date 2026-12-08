import { SITE, PAGES } from '../lib/site.mjs';

// 恰好 5 条，全部带尾斜杠，不含 404。
export function GET() {
  const lastmod = '2026-12-09';
  const urls = PAGES.map(
    (p) =>
      `  <url>\n    <loc>${new URL(p.path, SITE.url).href}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`,
  ).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
