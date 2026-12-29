import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker from '../src/worker.js';
import {rankingPageFromData} from '../src/rank-pages.js';
import {shell} from '../src/render.js';
import {RankMap, mapSelection} from '../public/modules/rank-map.js';

test('a deferred map follows focus and the latest country filter, ignoring removed results',()=>{
  const cities=[{slug:'chiang-mai',countryId:'TH'},{slug:'da-nang',countryId:'VN'}];
  const groups=new Map([['TH',{visible:[cities[0]]}],['VN',{visible:[cities[1]]}],['CN',{visible:[]}]]);
  const map=Object.create(RankMap.prototype);
  map.update([], 'CN');
  map.update(cities, '');
  map.highlight('da-nang');
  assert.deepEqual(mapSelection(map.cities,groups,map),['VN','da-nang']);
  map.update(cities.slice(0,1), '');
  assert.deepEqual(mapSelection(map.cities,groups,map),['TH',null]);
  map.update(cities, '');
  assert.deepEqual(mapSelection(map.cities,groups,map),['TH',null]);
  map.update([], 'CN');
  assert.deepEqual(mapSelection(map.cities,groups,map),['CN',null]);
  map.clear();
  map.update([], '');
  assert.deepEqual(mapSelection(map.cities,groups,map),[undefined,null]);
});

test('ranking hints match only the modules used at startup, including mounted pages',async()=>{
  const root=new URL('../public/',import.meta.url);
  const files=new Set();
  async function visit(url){
    if(files.has(url.href))return;
    files.add(url.href);
    const source=await readFile(url,'utf8');
    for(const [,path] of source.matchAll(/^import\s+(?:[^;]*?\s+from\s*)?['"](\.[^'"]+\.js)['"]/gm)){
      await visit(new URL(path,url));
    }
  }
  for(const path of ['app.js','modules/rank-ui.js','modules/workday-ui.js'])await visit(new URL(path,root));
  files.delete(new URL('app.js',root).href);
  const catalog=JSON.parse(await readFile(new URL('published-pages/rankings.json',root)));
  const page=rankingPageFromData(catalog,new URL('https://example.org/'));
  for(const base of ['','/nomads']){
    const env={SITE_ORIGIN:'https://example.org'+base};
    const head=shell({env,...page}).split('</head>')[0];
    const hints=Array.from(head.matchAll(/rel="modulepreload" href="([^"]+)"/g),m=>m[1]);
    assert.deepEqual(hints.sort(),[...files].map(file=>base+'/'+file.slice(root.href.length)).sort());
    assert.doesNotMatch(head,/InterVariable|agent-ui\.js|share-render\.js/);
    const detail=shell({env,path:'/cities/da-nang/',title:'岘港',description:'',body:''});
    assert.doesNotMatch(detail,/modulepreload/);
    assert.doesNotMatch(detail,/InterVariable/);
  }
});

test('ranking photos wait for the viewport, with a native lazy fallback when scripting is disabled',async()=>{
  const catalog=JSON.parse(await readFile(new URL('../public/published-pages/rankings.json',import.meta.url)));
  const page=rankingPageFromData(catalog,new URL('https://example.org/'));
  const html=shell({env:{SITE_ORIGIN:'https://example.org/nomads'},...page});
  const photos=Array.from(html.matchAll(/<a class="rank-photo"[^>]*>(.*?)<\/a>/gs),m=>m[1]);
  assert.equal(photos.length,40);
  for(const item of photos){
    const pair=item.match(/^<template data-rank-image>(.+)<\/template><noscript>(.+)<\/noscript>$/s);
    assert.ok(pair,item);
    assert.equal(pair[1],pair[2]);
    assert.match(pair[1],/<img src="\/nomads\/images\/city-[\w-]+\.webp" .*loading="lazy"/);
  }
  assert.doesNotMatch(await readFile(new URL('../public/rankings.css',import.meta.url),'utf8'), /url\(.*InterVariable/);
});

test('missing pages do not preload the ranking client',async()=>{
  const result=await worker.fetch(new Request('https://nomads.cubxxw.com/nomads/no-such-city/'),{
    PREVIEW:'true',SITE_ORIGIN:'https://roamorrow.com/nomads',
  },{waitUntil(){}});
  assert.equal(result.status,404);
  assert.doesNotMatch(await result.text(),/modulepreload/);
});

test('each release uses one browser path for preloads and the whole client import graph',async()=>{
  const {mountedRequest,releaseScripts}=await import('../src/site-path.js');
  const origin='https://example.org',root=new URL('../public/',import.meta.url);
  for(const base of ['','/nomads']){
    const env={SITE_ORIGIN:origin+base,RELEASE_ID:'nomads-a1b2c3d4e5f67890',ASSETS:{
      async fetch(req){
        const path=new URL(req.url).pathname;
        return new Response(await readFile(new URL(path.slice(1),root)),{headers:{'x-asset':path}});
      },
    }};
    const prefix=base+'/client/'+env.RELEASE_ID;
    const body='<script type="module" src="'+base+'/modules/workday-ui.js"></script>';
    const page=shell({env,body,title:'Cities',description:'',ranking:true});
    assert.ok(page.includes('src="'+prefix+'/app.js"'));
    assert.ok(page.includes('src="'+prefix+'/modules/workday-ui.js"'));
    assert.ok(page.includes('href="'+prefix+'/modules/workday.js"'));
    assert.equal(releaseScripts(page,env),page);
    assert.ok(!releaseScripts(body,{...env,RELEASE_ID:'local'}).includes('/client/'));
    assert.ok(!releaseScripts(body,{...env,RELEASE_ID:'nomads-0000000000000000'}).includes(prefix));
    const visited=new Set();
    async function visit(url){
      if(visited.has(url.href))return;
      visited.add(url.href);
      assert.ok(url.pathname.startsWith(prefix+'/'),url.href);
      const res=await mountedRequest(new Request(url),env,{},()=>assert.fail('unexpected page request'));
      assert.equal(res.headers.get('x-asset'),url.pathname.slice(prefix.length));
      for(const [,path] of (await res.text()).matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.[^'"]+\.m?js)['"]/g)){
        await visit(new URL(path,url));
      }
    }
    for(const path of ['app.js','modules/workday-ui.js','modules/city-ui.js'])await visit(new URL(origin+prefix+'/'+path));
    for(const path of ['modules/workday.js','modules/rank-ui.js','guide-assets/budget-model.mjs','vendor/qrcode/qrcode.mjs','vendor/fflate/fflate.mjs']){
      assert.ok(visited.has(origin+prefix+'/'+path),path);
    }
    for(const file of ['published-pages/rankings.json','city-guides/hidden.js','modules/other/file.js']){
      const path=prefix+'/'+file;
      const res=await mountedRequest(new Request(origin+path),{...env,ASSETS:{fetch:r=>new Response(new URL(r.url).pathname)}},{});
      assert.equal(await res.text(),path.slice(base.length));
    }
  }
});
