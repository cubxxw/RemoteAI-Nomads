import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { augmentGuideRuntime, cityGuideResponse } from '../src/city-guide-pages.js';
import { articleBySlug, publishedArticles } from '../src/article-catalog.js';
import { mountedRequest } from '../src/site-path.js';

const slug = 'malaysia-thirty-days-not-nights';
const article = articleBySlug(slug);
const sourceHTML = await readFile(new URL('../content/city-guides/' + slug + '.html', import.meta.url), 'utf8');
const publishedHTML = await readFile(new URL('../public/city-guides/' + slug + '.html', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../content/city-guides/publication.json', import.meta.url), 'utf8'));

test('approved Malaysia guide source keeps its published fingerprint and remains untouched', () => {
  assert.equal(article.slug, slug);
  assert.equal(article.kind, 'guide');
  assert.equal(article.topic, true);
  assert.equal(article.status, 'published');
  const approved = manifest.articles.find(entry => entry.slug === slug);
  assert.ok(approved);
  assert.equal(createHash('sha256').update(sourceHTML).digest('hex'), approved.sha256);
  assert.equal(approved.sourceFile, slug + '.html');
});

for (const base of ['', '/nomads']) {
  test('Malaysia guide at mount "' + (base || '/') + '" loads one stay-check card after the summary via sitePath', async () => {
    const assetsRequested = [];
    const env = {
      SITE_ORIGIN: 'https://roamorrow.com' + base,
      PREVIEW: 'false',
      DB: { prepare() { throw Error('Guide must not query D1'); } },
      ASSETS: {
        async fetch(request) {
          const path = new URL(request.url).pathname;
          assetsRequested.push(path);
          assert.equal(path, article.assetPath);
          return new Response(publishedHTML, { headers: { 'Content-Type': 'text/html' } });
        },
      },
    };
    const response = await cityGuideResponse(new Request('https://roamorrow.com/guides/' + slug + '/'), env);
    assert.equal(response.status, 200);
    const body = await response.text();
    const prefix = base;

    // Exactly one card, stylesheet and module script; both root and /nomads mounts work.
    assert.equal((body.match(/class="stay-check"/g) || []).length, 1);
    assert.equal((body.match(/id="stay-check"/g) || []).length, 1);
    assert.equal((body.match(/data-stay-check(?=["\s>])/g) || []).length, 1);
    assert.equal((body.match(/核对我的返程日/g) || []).length, 1);
    assert.equal((body.match(new RegExp('href="' + prefix + '/stay-check\\.css"', 'g')) || []).length, 1);
    assert.equal((body.match(new RegExp('src="' + prefix + '/modules/stay-check\\.js"', 'g')) || []).length, 1);
    if (prefix) {
      assert.doesNotMatch(body, /\/nomads\/nomads\/stay-check/);
      assert.ok(body.includes('href="/nomads/stay-check.css"'));
      assert.ok(body.includes('src="/nomads/modules/stay-check.js"'));
    } else {
      assert.doesNotMatch(body, /\/nomads\/stay-check|\/nomads\/modules\/stay-check/);
      assert.ok(body.includes('href="/stay-check.css"'));
      assert.ok(body.includes('src="/modules/stay-check.js"'));
    }

    // It sits after the answer-hero summary block and before the article reader.
    const heroStart = body.indexOf('<section class="answer-hero"');
    const heroEnd = body.indexOf('</section><section class="stay-check"');
    const sectionStart = body.indexOf('<section class="stay-check"');
    const readerStart = body.indexOf('<div class="reader">');
    const titleIndex = body.indexOf('核对我的返程日');
    assert.ok(heroStart >= 0, 'answer hero exists');
    assert.ok(heroEnd > heroStart, 'stay-check follows the summary section');
    assert.equal(sectionStart, heroEnd + '</section>'.length);
    assert.ok(readerStart > sectionStart, 'stay-check precedes the reader');
    assert.ok(titleIndex > heroStart && titleIndex < readerStart);

    // Static fallback is fully readable without JavaScript and has no inline code/form action.
    const section = body.slice(sectionStart, readerStart);
    assert.match(section, /从这里开始/);
    assert.match(section, /<ol>/);
    assert.match(section, /只数天数/);
    assert.match(section, /对照天数/);
    assert.match(section, /本页只接受一个已用天数汇总数/);
    assert.match(section, /需要浏览器启用 JavaScript/);
    assert.match(section, /href="#sources"/);
    assert.doesNotMatch(section, /<form\b|<script\b|\son[a-z]+=|\sstyle=/i);
    assert.doesNotMatch(body, /noindex/);

    // The approved article itself is still present and unchanged in place.
    assert.ok(body.includes('<article class="article">'));
    assert.ok(body.includes('看到槟城“一个月”的房价'));
    for (const id of ['section-1', 'section-2', 'section-3', 'section-4', 'section-5', 'sources', 'related']) {
      assert.ok(body.includes('id="' + id + '"'), 'article section ' + id);
    }
    assert.ok(body.indexOf('<article class="article">') > readerStart);
  });
}

for (const base of ['', '/nomads']) {
  test('stay-check static assets resolve at mount "' + (base || '/') + '"', async () => {
    const requested = [];
    const env = {
      SITE_ORIGIN: 'https://roamorrow.com' + base,
      PREVIEW: 'false',
      ASSETS: {
        async fetch(request) {
          const path = new URL(request.url).pathname;
          requested.push(path);
          const type = path.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8';
          return new Response(path, { headers: { 'Content-Type': type } });
        },
      },
    };
    for (const file of ['stay-check.css', 'modules/stay-check.js', 'modules/stay-check-model.js']) {
      requested.length = 0;
      const response = await mountedRequest(
        new Request('https://roamorrow.com' + (base || '') + '/' + file),
        env, {},
        () => new Response('unhandled', { status: 404 }),
      );
      assert.equal(response.status, 200, base + ' ' + file);
      assert.equal(await response.text(), '/' + file);
      assert.deepEqual(requested, ['/' + file]);
    }
  });
}

test('every other published article and a synthetic non-target guide get zero stay-check injection', async () => {
  const others = publishedArticles().filter(entry => entry.slug !== slug && entry.assetPath);
  assert.ok(others.length > 40);
  for (const other of others) {
    const html = await readFile(new URL('../public' + other.assetPath, import.meta.url), 'utf8');
    const output = augmentGuideRuntime(html, other, { SITE_ORIGIN: 'https://roamorrow.com/nomads' });
    assert.doesNotMatch(output, /data-stay-check|stay-check\.css|modules\/stay-check\.js|核对我的返程日/, other.slug);
  }
  const synthetic = '<!doctype html><html lang="zh-CN"><head><meta name="robots" content="index,follow"></head><body><main><section class="answer-hero"><h1>其他指南</h1><p>先核日期。</p></section><div class="reader"><article class="article"></article></div></main></body></html>';
  const output = augmentGuideRuntime(synthetic, {
    slug: 'another-guide', kind: 'guide', topic: true, title: '其他指南', summary: '先核日期。', citySlugs: [],
  }, { SITE_ORIGIN: 'https://roamorrow.com/nomads' });
  assert.doesNotMatch(output, /data-stay-check|stay-check\.css|modules\/stay-check\.js|核对我的返程日/);
});
