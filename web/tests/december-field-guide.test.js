import {PUBLIC_SNAPSHOT_DATE} from '../src/catalog-snapshot.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {gunzipSync} from 'node:zlib';
import {rankingPageFromData} from '../src/rank-pages.js';
import {shell} from '../src/render.js';
import {monthlyReference,RANKING_FX} from '../public/modules/budget-currency.js';
import {rankingShare} from '../public/modules/share-model.js';
import {SEASONAL_VIEW,parseState,packRankingData,unpackRankingData,rankCities} from '../public/modules/ranking.js';
import {withEditionTips,seasonalCityNote} from '../src/seasonal-notes.js';
import {climateStrip} from '../scripts/readme-climate.mjs';
const edition=JSON.parse(await readFile(new URL(`../data/readme-${SEASONAL_VIEW.id}.json`,import.meta.url)));
const current=JSON.parse(await readFile(new URL(`../data/seasonal-${SEASONAL_VIEW.id}.json`,import.meta.url)));

const fixture=path=>readFile(new URL(path,import.meta.url));
const catalog=JSON.parse(await fixture('../public/published-pages/rankings.json'));
const origin='https://roamorrow.com/nomads';
const render=query=>shell({...rankingPageFromData(catalog,new URL('https://example.org/'+query)),env:{SITE_ORIGIN:origin}});
test('all ten issue tips link to dated sources, and a different month restores the city summary',()=>{
  const html=render(`?month=${SEASONAL_VIEW.month}&season=${SEASONAL_VIEW.id}`);
  assert.equal((html.match(/class="rank-field-note"/g)||[]).length,10);
  for(const {slug} of edition.city_notes){
    assert.ok(html.includes('/nomads/cities/'+slug+'/?month='+SEASONAL_VIEW.month+'#seasonal-note-title-'+SEASONAL_VIEW.id));
    const note=seasonalCityNote(slug);
    assert.ok(note.includes('核对 '+current.checked_at));
    assert.ok(note.includes('查阅 '+current.checked_at));
  }
  assert.doesNotMatch(render('?month='+(SEASONAL_VIEW.month===1?2:1)),/class="rank-field-note"/);
  assert.match(seasonalCityNote('chiang-mai'),/2026-12-01 的观察/);
});
test('directory-only matches never receive a rank, even with custom weights and missing data enabled',()=>{
  const cities=catalog.filter(c=>c.visa.code==='unavailable');
  assert.equal(cities.length,5);
  for(const path of ['','?incomplete=1','?preset=safe','?q=taipei','?country=TW','?w=100,0,0,0,0,0']){
    assert.equal(rankCities(cities,parseState(new URL(origin+'/'+path))).length,0);
  }
  const page=render('?q=taipei&month=12');
  assert.match(page,/href="\/nomads\/cities\/taipei\/\?month=12"/);
  assert.doesNotMatch(page,/data-city="taipei"/);
});
test('packed rows preserve the order, scores and tips of all 350 source records',()=>{
  const full=withEditionTips(catalog);
  const compact=unpackRankingData(JSON.parse(JSON.stringify(packRankingData(full))));
  for (const suffix of ['?month=12','?country=CN&month=6','?preset=internet','?month=12&budgetCurrency=CNY&budget=6000']){
    const s=parseState(new URL(origin+'/'+suffix));
    const results=rows=>rankCities(rows,s).map(c=>[c.slug,c.score,c.editionTip]);
    assert.deepEqual(results(compact),results(full));
  }
});
test('CNY monthly amounts agree across the chart, the site and the share card',()=>{
  const page=render('?month=12&budgetCurrency=CNY&budget=6000&season=2026-12');
  assert.match(page,/≈¥5,679<\/strong><small>CNY \/ 月/);
  assert.ok(page.includes(RANKING_FX.source));
  assert.equal(monthlyReference(null,'CNY'),'—');
  const url=new URL(origin+'/?month=12&budgetCurrency=CNY&budget=6000&season=2026-12');
  const state=parseState(url), ranked=rankCities(catalog,state);
  const card=rankingShare(ranked,state,url.href);
  assert.ok(card.items[0].detail.includes(monthlyReference(ranked[0].budget,'CNY')));
  assert.ok(card.caveats.some(c=>c.includes(RANKING_FX.date)));
  const chart=climateStrip(catalog,edition);
  for(const slug of edition.featured){
    const c=catalog.find(c=>c.slug===slug);
    assert.ok(chart.includes(monthlyReference(c.budget,'CNY')));
    assert.ok(chart.includes(c.months[SEASONAL_VIEW.month-1].meanC.toFixed(1)+'°C'));
  }
});
test('the ECB delta round-trips the public seed and is safe to repeat',async()=>{
  const seed=JSON.parse(gunzipSync(await fixture('../data/public-catalog.json.gz')));
  assert.equal(PUBLIC_SNAPSHOT_DATE,seed.snapshot_date);
  assert.ok(render('').includes('公开快照 '+seed.snapshot_date.replaceAll('-','.')+' · 花费为历史参考'));
  const saved=seed.tables.find(t=>t.name==='fx_rates').rows;
  const latest=saved.filter(row=>row[4]==='2026-12-11');
  assert.equal(latest.length,29);
  assert.equal(saved.length,116);
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('PRAGMA foreign_keys=OFF');
    db.exec(seed.schema.find(s=>s.name==='fx_rates').sql);
    const insert=db.prepare('INSERT INTO fx_rates VALUES(?,?,?,?,?,?,?)');
    for(const row of saved.filter(r=>r[4]<'2026-12-11'))insert.run(...row);
    const sql=(await fixture('../data/updates/2026-12-11-ecb.sql')).toString();
    db.exec(sql);db.exec(sql);
    assert.deepEqual(db.prepare('SELECT * FROM fx_rates ORDER BY rowid').all().map(r=>Object.values(r)),saved);
    const rate=key=>latest.find(row=>row[2]===key)[3];
    assert.equal(RANKING_FX.cnyPerUSD,rate('CNY')/rate('USD'));
  }finally{db.close();}
});

test('mobile and desktop show the same sorting presets, including stored and custom views',()=>{
  for(const [query,selected] of [['','default'],['?preset=budget','budget'],['?preset=internet','internet'],['?w=100,0,0,0,0,0','']]){
    const html=render(query);
    const select=html.match(/<select id="rank-preset"[^>]*>(.*?)<\/select>/s)?.[1];
    assert.ok(select);
    const keys=Array.from(html.matchAll(/data-preset="([^"]+)"/g),m=>m[1]);
    assert.deepEqual(Array.from(select.matchAll(/value="([^"]+)"/g),m=>m[1]),keys);
    assert.equal(keys.length,5);
    assert.equal(select.match(/value="([^"]*)"(?: disabled)? selected/)?.[1],selected);
  }
});
