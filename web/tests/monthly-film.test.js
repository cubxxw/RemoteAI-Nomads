import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {featuredFilm, films, filmTeaser} from '../src/monthly-film.js';
import {generateSeasonalReadme} from '../scripts/update-seasonal-readme.mjs';
import worker from '../src/worker.js';

const web = new URL('../', import.meta.url);
const origin = 'https://roamorrow.com/nomads';
globalThis.caches = {default:{async match(){}, async put(){}}};
test.after(() => {delete globalThis.caches;});
const get = (path,method='GET') => worker.fetch(new Request(origin+path,{method}),
  {SITE_ORIGIN:origin,PREVIEW:'false',RELEASE_ID:'nomads-1234567890abcdef'}, {waitUntil(){}});

test('the monthly recommendation precedes the film, and no film downloads on the homepage', async()=>{
  const {updated} = await generateSeasonalReadme();
  const banner = 'web/public'+featuredFilm.path+'banner.webp';
  assert.ok(updated.indexOf('**首选') < updated.indexOf(banner));
  assert.ok(updated.indexOf(banner) < updated.indexOf('## 每月十城'));
  assert.ok(updated.includes(']('+origin+featuredFilm.path+')'));
  const html = filmTeaser();
  assert.ok(html.includes('href="'+featuredFilm.path+'"'));
  assert.match(html, /<video [^>]*preload="none"/);
  assert.doesNotMatch(html, /(?:src|poster)="[^"]+\.(mp4|vtt)|poster\.webp|autoplay/);
  assert.match(html, /loading="lazy" fetchpriority="low"/);
});

test('film archive has complete assets, working chapters and release-ready fast-start video', async()=>{
  const names = new Set(films.map(f=>f.id));
  assert.equal(names.size,films.length);
  assert.deepEqual([...names], [...names].sort().reverse());
  for (const f of films) {
    assert.match(f.id,/^20\d\d-(0[1-9]|1[0-2])$/);
    assert.ok(f.chapters.length && f.credits.length);
    assert.ok(f.chapters.every((c,i)=>c.at >= 0 && c.at < f.duration && (!i || c.at > f.chapters[i-1].at)));
    const asset=name=>new URL('public'+f.path+name,web);
    for(const file of ['banner.webp','thumb.webp','poster.webp']) assert.ok((await stat(asset(file))).size>0);
    assert.ok((await stat(asset('thumb.webp'))).size<20000);
    const movie=await readFile(asset('tour.mp4'));
    assert.ok(movie.length<4_400_000);
    assert.equal(movie.toString('ascii',4,8),'ftyp');
    assert.ok(movie.indexOf('moov')>0 && movie.indexOf('moov')<movie.indexOf('mdat'));
    const vtt=await readFile(asset('zh.vtt'),'utf8');
    assert.match(vtt,/^WEBVTT/);
    const times=[...vtt.matchAll(/(\d\d):(\d\d):(\d\d\.\d{3})/g)].map(m=>3600*m[1]+60*m[2]+Number(m[3]));
    assert.ok(times.length>2 && times.every((t,i)=>i===0 || t>=times[i-1]));
    assert.equal(times.at(-1),f.duration);
    for(const c of f.chapters) assert.ok(times.some(t=>Math.abs(t-c.at)<.002));
    assert.ok((await stat(new URL('../'+f.source,web))).size>0);
  }
});

test('permanent film URLs serve standalone players, captions and fixed city months under the mounted site',async()=>{
  for(const film of films){
    const res=await get(film.path);
    assert.equal(res.status,200);
    const html=await res.text();
    for(const file of ['tour.mp4','zh.vtt','poster.webp']) assert.ok(html.includes('/nomads'+film.path+file));
    assert.ok(html.includes('rel="canonical" href="'+origin+film.path+'"'));
    assert.match(html,/"@type":"VideoObject"/);
    assert.ok(html.includes('property="og:image" content="'+origin+film.path+'poster.webp"'));
    assert.ok(html.includes('property="og:image:width" content="1440"'));
    assert.ok(html.includes('property="og:image:height" content="810"'));
    for(const c of film.chapters){
      assert.ok(html.includes('data-chapter="'+c.at+'"'));
      assert.ok(html.includes('href="/nomads/cities/'+c.slug+'/?month='+film.month+'" data-fixed-month'));
    }
    assert.match(await (await get(film.path+'?ref=readme')).text(),/noindex/);
    assert.equal((await (await get(film.path,'HEAD')).text()),'');
  }
  assert.equal((await get('/films/not-published/')).status,404);
});
