// 站点配置。sitemap、导航、verify 都从这里来。
import { publishedPosts } from './posts.mjs';

export const SITE = {
  name: 'slimifygif',
  url: 'https://slimifygif.com',
  tagline: 'GIF tools that run in your browser',
};

// 固定 7 页（含 404 之外的其它页），加已发布的博客文章。
const STATIC_PAGES = [
  '/',
  '/gif-editor/',
  '/blog/',
  '/about/',
  '/contact/',
  '/privacy/',
  '/terms/',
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
