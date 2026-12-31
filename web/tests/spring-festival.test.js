import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import festival from '../data/spring-festival-2027.json' with {type:'json'};
import {festivalActive, festivalCities, springFestival} from '../src/spring-festival.js';
import {generateSeasonalReadme} from '../scripts/update-seasonal-readme.mjs';
import {SEASONAL_VIEW} from '../public/modules/ranking.js';
import {mountMarkup} from '../public/modules/site-path.js';
import {rankingPageFromData} from '../src/rank-pages.js';

const catalog = JSON.parse(await readFile(new URL('../public/published-pages/rankings.json',import.meta.url)));
const active = festivalActive(SEASONAL_VIEW.id);

test('festival picks keep the evidence window, event status and city identity', async () => {
  const rows = festivalCities(catalog);
  assert.equal(rows.length,8);
  assert.equal(new Set(rows.map(c=>c.slug)).size,8);
  const ledger = await readFile(new URL('../../research/2026-12-31-spring-festival.md',import.meta.url),'utf8');
  assert.ok(ledger.includes(festival.holidayUrl));
  for (const c of rows) {
    assert.equal(c.when.includes('待核'),!c.confirmed);
    assert.match(c.scope,/^202[56]/);
    assert.match(c.crowd,/万人次$/);
    assert.ok(c.links.length);
    for (const [,url] of c.links) {
      assert.equal(new URL(url).protocol,'https:');
      assert.ok(ledger.includes(url),url);
    }
  }
});

test('festival never changes missing data to zero, or recommends unavailable destinations', () => {
  const source = catalog.find(c=>c.slug==='guangzhou');
  const [row] = festivalCities([{...source,budget:null,months:[]}]);
  assert.deepEqual([row.cost,row.temperature,row.rain],['月费待补','均温待补','降水待补']);
  assert.deepEqual(festivalCities([{...source,visa:{code:'unavailable'}}]),[]);
  assert.equal(springFestival([]),'');
  assert.equal(festivalActive('2027-01'),true);
  assert.equal(festivalActive('2027-02'),true);
  assert.equal(festivalActive('2027-03'),false);
});

test('README and filtered homepage retain February links, activity dates and crowd scope', async () => {
  const {updated} = await generateSeasonalReadme();
  const url = new URL('https://roamorrow.com/nomads/?month=1&budget=200');
  const html = mountMarkup(rankingPageFromData(catalog,url).body,'/nomads');
  assert.equal(html.includes('id="spring-festival"'),active);
  assert.equal(updated.includes('https://roamorrow.com/nomads/#spring-festival'),active);
  if (!active) return;
  assert.ok(html.includes(festival.lead) && updated.includes(festival.lead));
  const readme = updated.split('## 2027 春节去哪儿')[1].split('\n## ')[0];
  assert.ok(!readme.includes('/films/'), 'the monthly film is a separate heading');
  const sections = readme.split('**春节场次待核**');
  const groups = html.split('id="spring-festival"')[1].split('</details>')[0].split('<h2>春节场次待核');
  for (const c of festivalCities(catalog)) {
    const index = c.confirmed ? 0 : 1;
    assert.ok(sections[index].includes(c.path) && groups[index].includes(c.path),c.slug);
    assert.ok(html.includes('href="/nomads'+c.path+'" data-fixed-month'));
    assert.ok(updated.includes('https://roamorrow.com/nomads'+c.path));
    for (const value of [c.when,c.crowd,c.scope,c.temperature,c.cost]) {
      assert.ok(updated.includes(value) && html.includes(value),value);
    }
    for (const value of [c.scene,c.tip,c.rain]) assert.ok(html.includes(value),value);
  }
});
