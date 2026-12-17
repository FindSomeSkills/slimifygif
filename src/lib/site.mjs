// 站点配置。sitemap、导航、verify 都从这里来。
import { publishedPosts } from './posts.mjs';

export const SITE = {
  name: 'slimifygif',
  url: 'https://slimifygif.com',
  tagline: 'GIF tools that run in your browser',
};

// 全站最近一次改版日期。可见的 Last updated、JSON-LD 的 dateModified、
// sitemap 的 lastmod 都取这一处，改一处自动同步（模板 §十）。
export const SITE_UPDATED = '2026-12-18';
export const SITE_UPDATED_LABEL = '18 December 2026';

// 固定 8 页（含 404 之外的其它页），加已发布的博客文章。
const STATIC_PAGES = [
  '/',
  '/gif-editor/',
  '/blog/',
  '/about/',
  '/contact/',
  '/privacy/',
  '/terms/',
  '/changelog/',
];

export const PAGES = [
  ...STATIC_PAGES.map((path) => ({ path, key: path })),
  ...publishedPosts().map((post) => ({ path: `/blog/${post.slug}/`, key: post.slug })),
];

export const NAV = [
  { label: 'Compressor', href: '/' },
  { label: 'Editor', href: '/gif-editor/' },
  { label: 'Blog', href: '/blog/' },
  { label: 'About', href: '/about/' },
  { label: 'Contact', href: '/contact/' },
];
