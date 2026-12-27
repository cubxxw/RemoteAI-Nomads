import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {arrival, cafe, clock, kitchen, stops} from '../public/modules/trip-math.js';
import {publishedArticles} from '../src/article-catalog.js';
import {augmentGuideRuntime} from '../src/city-guide-pages.js';
import next from '../data/guide-next.json' with {type:'json'};

test('pay for a full shopping basket when an extra meal crosses the boundary', () => {
  const quote = meals => kitchen({premium:30000, setup:6000, grocery:7200, portions:6, outside:3200, meals});
  assert.equal(quote(0).savings, -36000);
  assert.equal(quote(18).savings, 0);
  assert.deepEqual(quote(19), {batches:4, spare:5, cooking:64800, bought:60800, savings:-4000});
  assert.equal(quote(21).savings, 2400);
});

test('switching to a desk on weekdays leaves weekend café visits and fares in both totals', () => {
  const quote = {weekdays:2, weekends:1, weekdaySpend:2100, weekendSpend:3200, fare:300, pass:1800};
  assert.deepEqual(cafe(quote), {work:4800, rest:3500, total:8300, alternate:7100, savings:1200});
  assert.equal(cafe({...quote, weekdays:0}).savings, 0);
});

test('compare the meeting with Beijing time across midnight', () => {
  const flight = {city:'baku', land:910, exit:45, wait:15, ride:45, settle:15, meeting:1200, tomorrow:0};
  assert.deepEqual(arrival(flight), {elapsed:120, local:1030, beijing:1270, margin:-70});
  const late = arrival({...flight, land:1380, meeting:300, tomorrow:1});
  assert.equal(clock(late.beijing), '次日 05:00');
  assert.equal(late.margin, 0);
  assert.equal(clock(2880), '2 天后 00:00');
  assert.equal(arrival({...flight, city:'shenzhen'}).margin, 170);
});

test('January 2027 offsets agree with local time at UTC midnight', () => {
  const zones = {baku:'Asia/Baku', shenzhen:'Asia/Shanghai', 'abu-dhabi':'Asia/Dubai', fethiye:'Europe/Istanbul'};
  for (const [city, {offset}] of Object.entries(stops)) {
    assert.ok(zones[city]);
    const time = new Intl.DateTimeFormat('en-GB', {timeZone:zones[city], hour:'2-digit', minute:'2-digit'});
    assert.equal(time.format(Date.UTC(2027,0,15)), clock(offset * 60));
  }
});

test('all published articles are linked from at least one other guide', async () => {
  const articles = publishedArticles();
  const slugs = new Set(articles.map(a => a.slug));
  for (const [slug, links] of Object.entries(next)) {
    assert.ok(slugs.has(slug), slug);
    assert.equal(new Set(links).size, links.length);
    for (const link of links) assert.ok(link !== slug && slugs.has(link), link);
  }
  const targets = new Set();
  for (const article of articles.filter(a => a.assetPath)) {
    const body = await readFile(new URL('../public'+article.assetPath, import.meta.url), 'utf8');
    const html = augmentGuideRuntime(body, article, {SITE_ORIGIN:'https://roamorrow.com/nomads'});
    for (const [,path] of html.matchAll(/<a\b[^>]*\bhref="(?:https:\/\/roamorrow\.com)?\/nomads(\/(?:guides|compare)\/[a-z0-9-]+\/)(?:#[^"]*)?"/gi)) {
      if (path !== article.path) targets.add(path);
    }
  }
  assert.deepEqual(articles.filter(a => !targets.has(a.path)).map(a => a.slug), []);
});
