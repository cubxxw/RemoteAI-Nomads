import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {featuredFilm, films, filmTeaser, filmPage, filmForIssue} from '../src/monthly-film.js';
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

test('film playback can probe and seek when the static binding only returns the whole MP4', async()=>{
  const data = new Uint8Array([3,1,4,1,5,9,2,6]);
  async function media(range, {method='GET', size=true, path=featuredFilm.path+'tour.mp4', validator, status=200}={}) {
    const headers = {};
    if (range) headers.Range = range;
    if (validator) headers['If-Range'] = validator;
    const env = {SITE_ORIGIN:origin, ASSETS:{fetch(req) {
      assert.equal(new URL(req.url).pathname,path);
      const meta = {'Content-Type':'video/mp4',ETag:'"latest"'};
      if (size) meta['Content-Length']=String(data.length);
      return new Response(method==='HEAD'?null:data,{status,headers:meta});
    }}};
    return worker.fetch(new Request(origin+path,{method,headers}),env,{waitUntil(){}});
  }
  for (const [range,first,last] of [['0-1',0,1],['4-',4,7],['0-',0,7],['-3',5,7],['3-5',3,5],['7-80',7,7],['-20',0,7]]) {
    for (const size of [true,false]) {
      const res=await media('bytes='+range,{size,validator:'"latest"'});
      assert.equal(res.status,206);
      assert.equal(res.headers.get('Content-Range'),'bytes '+first+'-'+last+'/8');
      assert.equal(res.headers.get('Content-Length'),String(last-first+1));
      assert.equal(res.headers.get('Accept-Ranges'),'bytes');
      assert.deepEqual(new Uint8Array(await res.arrayBuffer()),data.slice(first,last+1));
    }
  }
  for (const range of ['bytes=8-','bytes=5-2','bytes=-0']) {
    const res=await media(range);
    assert.equal(res.status,416);
    assert.equal(res.headers.get('Content-Range'),'bytes */8');
    assert.equal((await res.arrayBuffer()).byteLength,0);
  }
  for (const [range,opts] of [[null,{}],['bytes=0-1,3-5',{}],['unknown',{}],['bytes=2-',{validator:'"old"'}]]) {
    const res=await media(range,opts);
    assert.equal(res.status,200);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()),data);
  }
  const head=await media('bytes=0-1',{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(head.headers.get('Accept-Ranges'),'bytes');
  assert.equal(head.body,null);
  for (const opts of [{path:'/other/tour.mp4'},{status:404},{status:206}]) {
    const res=await media('bytes=2-3',opts);
    assert.equal(res.status,opts.status || 200);
    assert.equal(res.headers.get('Content-Range'),null);
  }
});

// The next issue may be published early without replacing this month's entry.
test('a festival preview keeps the current film featured and unknown holiday budgets empty',()=>{
  const january=films.find(f=>f.id==='2027-01');
  const february=films.find(f=>f.id==='2027-02');
  assert.equal(filmForIssue('2027-01',[february,january]),january);
  const f=films.find(f=>f.id==='2027-02');
  assert.equal(f.budget,null);
  assert.ok(f.chapters.every(c=>c.cost===null));
  const page=filmPage(f.id,{SITE_ORIGIN:origin});
  assert.match(page.body,/春节住房预算待询/);
  assert.doesNotMatch(page.body,/≈¥0|budget=null|budget=6000/);
  if(featuredFilm.id==='2027-01') assert.ok(filmTeaser().includes(f.path));
});
