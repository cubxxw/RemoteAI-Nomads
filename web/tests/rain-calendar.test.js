import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import cities from '../data/rain-calendar.json' with {type:'json'};
import {firstPair,readPair,readings,summarize} from '../public/modules/rain-calendar.js';
import {guideShare} from '../public/modules/share-guide-model.js';
import {articleBySlug,relatedArticlesHTML} from '../src/article-catalog.js';
import {guideCityName} from '../src/guide-covers.js';
import {rainFeature} from '../src/rain-feature.js';

const file = path=>readFile(new URL(path,import.meta.url),'utf8');
const entry = articleBySlug('rain-calendar');
const guide = await file('../content/city-guides/rain-calendar.html');
const page = JSON.parse(guide.match(/id="guide-config">(.+?)<\/script>/)[1]);
const catalog = JSON.parse(await file('../public/published-pages/rankings.json'));

test('all calendar days, month values and linked cities agree with the public catalog',()=>{
  assert.deepEqual(page.calendar,cities);
  assert.deepEqual(entry.citySlugs,Object.keys(cities));
  assert.equal(entry.citySlugs.length,16);
  let count=0;
  for(const [slug,city] of Object.entries(cities)){
    const row=catalog.find(c=>c.slug===slug);
    assert.deepEqual(row.climateModels,['ERA5']);
    const url=new URL(city.source);
    assert.equal(url.hostname,'archive-api.open-meteo.com');
    assert.equal(url.searchParams.get('timezone'),'UTC');
    assert.equal(Number(url.searchParams.get('latitude')),row.lat);
    assert.equal(Number(url.searchParams.get('longitude')),row.lon);
    assert.notEqual(guideCityName(slug),slug);
    assert.ok(relatedArticlesHTML(slug).includes(entry.path));
    assert.equal(city.months.length,12);
    city.months.forEach(({days,mean,high,mm},i)=>{
      const ref=row.months[i];
      assert.deepEqual([mean,high,mm],[ref.meanC,ref.highC,ref.rainMm]);
      assert.equal(days.length,3);
      days.forEach((bands,y)=>{
        assert.match(bands,/^[012]+$/);
        assert.equal(bands.length,new Date(Date.UTC(2023+y,i+1,0)).getUTCDate());
        count+=bands.length;
      });
    });
  }
  assert.equal(count,17536);
});

test('defaults, heavy precipitation, leap day and the island reversal use actual day counts',()=>{
  const results=(a,b,m,mm)=>[a,b].map(s=>summarize(cities[s],m,mm).total);
  assert.deepEqual(results('chiang-mai','da-nang',1,1),[2,56]);
  assert.deepEqual(results('chiang-mai','da-nang',1,10),[0,17]);
  assert.deepEqual(results('phuket','ubud',1,1),[19,83]);
  assert.deepEqual(results('phuket','ubud',8,1),[75,32]);
  assert.equal(summarize(cities.ubud,2).size,85);
  assert.match(rainFeature(),/2 天[\s\S]*56 天/);
  assert.ok(guide.includes(readings(cities,firstPair,'/nomads')));
  assert.ok(readings(cities,{a:'ubud',b:'phuket',month:8,mm:1},'').includes('href="/compare/phuket-vs-ubud/?month=8"'));
  execFileSync(process.execPath,['scripts/build-rain-guide.mjs','--check'],{cwd:new URL('../',import.meta.url)});
});

test('the text breakdown includes every day in its actual band, even on leap day',()=>{
  const html=readings(cities,{a:'xiamen',b:'wanning',month:2,mm:10},'/nomads');
  const text=html.split('<details class="rain-dates">')[1];
  assert.match(text,/厦门 · 2024 年 2 月/);
  assert.match(text,/万宁 · 2025 年 2 月/);
  const rows=[...text.matchAll(/<dl>(.*?)<\/dl>/g)];
  const expected=[...cities.xiamen.months[1].days,...cities.wanning.months[1].days];
  assert.equal(rows.length,expected.length);
  rows.forEach(([,row],i)=>{
    const groups=[...row.matchAll(/<dd>(.*?)<\/dd>/g)];
    assert.equal(groups.length,3);
    const entries=groups.flatMap(([,dates],band)=>(dates.match(/\d+/g)||[]).map(date=>[Number(date),String(band)]));
    assert.deepEqual(entries.sort((a,b)=>a[0]-b[0]),Array.from(expected[i],(band,d)=>[d+1,band]));
  });
});

test('only distinct public cities, month and threshold survive a share round trip',()=>{
  assert.deepEqual(readPair(cities,'?a=constructor&b=__proto__&month=13&mm=-1'),firstPair);
  assert.deepEqual(readPair(cities,'?a=chiang-mai&b=chiang-mai&month=1.5'),firstPair);
  const card=guideShare(page,entry,'https://roamorrow.com/nomads/guides/rain-calendar/?a=phuket&b=ubud&month=8&mm=1&housing=200&extra=x');
  assert.equal(card.url,'https://roamorrow.com/nomads/guides/rain-calendar/?a=phuket&b=ubud&month=8&mm=1#calendar');
  assert.deepEqual(card.facts.map(f=>f.value),['75 / 93 天','32 / 93 天']);
  assert.match(card.title,/普吉与乌布/);
});

test('the portrait carries one cell per day for both cities, and respects the shared threshold',async()=>{
  const {prepareShareLayout}=await import('../public/modules/share-render.js');
  const {createShare}=await import('../public/modules/share-model.js');
  const ctx={measureText:t=>({width:[...t].length*24})};
  for (const mm of [1,10]) {
    const card=createShare(guideShare(page,entry,'https://roamorrow.com/nomads/guides/rain-calendar/?mm='+mm));
    const blocks=textOnly=>prepareShareLayout(ctx,card,'portrait',{textOnly}).layout.pages[0].blocks;
    const cells=blocks(false).filter(b=>b.role==='rain-day');
    assert.equal(cells.length,186);
    assert.equal(cells.filter(b=>b.color==='#167466').length,mm===1?58:17);
    assert.equal(blocks(true).filter(b=>b.role==='rain-day').length,0);
  }
});
