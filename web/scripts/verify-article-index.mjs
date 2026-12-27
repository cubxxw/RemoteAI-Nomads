// Read-only check of public URLs. Only Search Console can confirm Google's index status.
import {setTimeout as delay} from 'node:timers/promises';
import {publishedArticles} from '../src/article-catalog.js';
import {inspect} from './audit-seo.mjs';

const base = 'https://roamorrow.com/nomads';
const urls = new Map(publishedArticles().map(a => [base + a.path, a.updatedAt]));
const incoming = new Map([...urls.keys()].map(url => [url, new Set()]));

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {redirect:'manual', signal:AbortSignal.timeout(35000)});
      const html = await response.text();
      if (response.status !== 200) throw Error('HTTP ' + response.status);
      return {html, robots:response.headers.get('x-robots-tag') || ''};
    } catch (error) {
      if (attempt >= 2) throw error;
      await delay(1000 * 2 ** attempt);
    }
  }
}

const sitemap = (await get(base + '/sitemap.xml')).html;
const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([,xml]) => ({
  url:xml.match(/<loc>(.*?)<\/loc>/)?.[1], lastmod:xml.match(/<lastmod>(.*?)<\/lastmod>/)?.[1],
}));
const rows = [...urls].map(([url,updatedAt]) => ({url, updatedAt, errors:[]}));
const queue = rows.values();
async function worker() {
  for (const row of queue) {
    const {url, updatedAt, errors} = row;
    const matches = entries.filter(item => item.url === url);
    row.sitemapCount = matches.length;
    row.lastmod = matches[0]?.lastmod;
    if (matches.length !== 1 || row.lastmod !== updatedAt) errors.push('sitemap');
    try {
      const {html, robots} = await get(url);
      const page = inspect({url, html});
      row.status = 200;
      row.canonical = page.canonical;
      row.title = page.title;
      if (page.canonical.length !== 1 || page.canonical[0] !== url) errors.push('canonical');
      const directives = [...html.matchAll(/<meta\b[^>]*\bname=["'](?:robots|googlebot)["'][^>]*>/gi)];
      if (/\b(noindex|none)\b/i.test(robots+' '+directives.join(' '))) errors.push('robots');
      if (!page.title || !page.description || page.h1Count !== 1 || page.invalidSchema) errors.push('content');
      for (const href of page.links) {
        const ref = new URL(href, url);
        ref.hash = '';
        if (ref.href !== url) incoming.get(ref.href)?.add(url);
      }
    } catch (error) {
      errors.push(error.message);
    }
  }
}
await Promise.all(Array.from({length:4}, worker));
for (const row of rows) {
  row.incomingArticles = incoming.get(row.url).size;
  if (!row.incomingArticles) row.errors.push('no incoming link');
}
const failed = rows.filter(row => row.errors.length);
console.log(JSON.stringify({checkedAt:new Date().toISOString(), sitemapSize:entries.length, rows}, null, 2));
console.error(rows.length + ' articles, ' + failed.length + ' failed. This does not verify Google indexing.');
if (failed.length) process.exitCode = 1;
