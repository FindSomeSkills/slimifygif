import { defineConfig } from 'astro/config';

// 站点固定地址：canonical、og:url、sitemap 全部从这里来。
// 不读环境变量——留成 localhost 会把本机当正版地址告诉搜索引擎。
export default defineConfig({
  site: 'https://slimifygif.com',
  trailingSlash: 'always',
  // CSS 一律内联：单文件 HTML，页面不发裸路径资源请求，verify 的「裸路径内链」判据因此继续成立
  build: { format: 'directory', inlineStylesheets: 'always' },
});
