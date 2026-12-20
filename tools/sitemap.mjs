import { checkPosts, postPath } from '../workspace/blog/page.mjs';

// The sitemap gets only validated post paths, immediately after the blog index.
export function sitemapXml(paths, posts) {
  const blogPaths = checkPosts(posts).map(postPath);
  const urls = paths.flatMap(path => path === '/blog/' ? [path, ...blogPaths] : [path]);
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url => `<url><loc>https://zelinzhu-richard.github.io${url}</loc></url>`).join('')}</urlset>\n`;
}
