import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {rankingPageFromData} from '../src/rank-pages.js';
import {shell} from '../src/render.js';
import {publishedArticles} from '../src/article-catalog.js';
import {SEASONAL_VIEW} from '../public/modules/ranking.js';

const startupPath=new URL('../public/ranking-startup.js',import.meta.url);
async function startupFixture({records={},search='',compact=false,denied=false}={}){
  const dataset={},storage=new Map(Object.entries(records)),events=new Map(),timers=[],status={hidden:false,textContent:'正在恢复选城偏好…'};
  const context={document:{documentElement:{dataset},currentScript:{dataset:{compact:String(compact)}},querySelector:selector=>selector==='[data-ranking-readiness]'?status:null},location:{search},localStorage:{getItem(key){if(denied)throw new Error('unavailable');return storage.get(key)??null;}},addEventListener:(name,listener)=>events.set(name,listener),setTimeout:(callback,delay)=>timers.push({callback,delay})};
  vm.runInNewContext(await readFile(startupPath,'utf8'),context);
  return {dataset,events,timers,status};
}
const startup=async options=>(await startupFixture(options)).dataset;
const preference=query=>JSON.stringify({version:1,query});

test('startup preserves the introduction on a first visit',async()=>{
  assert.deepEqual(await startup(),{rankingIntro:'expanded',rankingLayout:'cards'});
});
test('saved filters choose the compact heading before any ranking markup can paint',async()=>{
  assert.deepEqual(await startup({records:{'nomads-ranking-view-v1':preference('abroad=1&month=10&season=2026-10'),'nomads-ranking-layout-v1':'list'}}),{rankingIntro:'compact',rankingLayout:'list',rankingRestoring:'true'});
});
test('explicit URL keeps its server results visible and takes precedence over saved filters',async()=>{
  assert.deepEqual(await startup({search:'?country=CN',compact:true,records:{'nomads-ranking-view-v1':preference('country=JP')}}),{rankingIntro:'compact',rankingLayout:'cards'});
});
test('returning without filters still shows the current issue, even with the former visit flag',async()=>{
  assert.deepEqual(await startup({records:{'nomads-ranking-visited-v1':'true'}}),{rankingIntro:'expanded',rankingLayout:'cards'});
});
test('journey month restoration also prevents default-city flashes',async()=>{
  const result=await startup({records:{'nomads-trip-month-v1':'11'}});
  assert.equal(result.rankingIntro,'compact');assert.equal(result.rankingRestoring,'true');
});
test('blocked or corrupt storage falls back to the public first-visit view',async()=>{
  assert.deepEqual(await startup({denied:true}),{rankingIntro:'expanded',rankingLayout:'cards'});
  assert.deepEqual(await startup({records:{'nomads-ranking-view-v1':'{bad','nomads-ranking-layout-v1':'unknown','nomads-trip-month-v1':'13'}}),{rankingIntro:'expanded',rankingLayout:'cards'});
});
test('ranking includes a blocking same-origin startup before its markup and named display buttons',()=>{
  const page=rankingPageFromData([],new URL('https://nomads.test/'));
  const html=shell({...page,env:{SITE_ORIGIN:'https://roamorrow.com/nomads'}});
  const script=html.match(/<script src="\/nomads\/ranking-startup\.js"[^>]*><\/script>/)?.[0];
  assert.ok(script);assert.doesNotMatch(script,/\b(?:async|defer|type)\b/);
  assert.ok(html.indexOf(script)<html.indexOf('id="ranking-root"'));
  assert.match(html,/href="\/nomads\/ranking-presentation\.css"/);
  for(const layout of ['cards','list'])assert.match(html,new RegExp('data-ranking-layout="'+layout+'"[^>]*aria-pressed="(?:true|false)"'));
});

test('homepage features the published guide for the current recommendation edition',()=>{
  const guide=publishedArticles().find(article=>article.slug===SEASONAL_VIEW.guideSlug);
  assert.ok(guide?.path.startsWith('/guides/'));
  const page=rankingPageFromData([],new URL('https://roamorrow.com/nomads/'));
  const html=shell({...page,env:{SITE_ORIGIN:'https://roamorrow.com/nomads'}});
  const topic=html.match(/<a class="scene-topic scene-topic-wide"[^>]*>.*?<\/a>/s)?.[0];
  assert.ok(topic?.includes(`href="/nomads${guide.path}"`));
  assert.ok(topic.includes(`<strong>${SEASONAL_VIEW.month} 月去哪旅居</strong>`));
});

test('both entry scripts immediately restore public links on failure',async()=>{
  for (const src of ['/nomads/app.js','/nomads/client/nomads-1234567812345678/ranking-app.js']) {
    const h=await startupFixture({records:{'nomads-ranking-view-v1':preference('country=CN')}});
    const fail=path=>h.events.get('error')({target:{tagName:'SCRIPT',getAttribute:()=>path}});
    fail('/nomads/other-app.js');
    assert.equal(h.dataset.rankingRestoring,'true');
    fail(src);
    assert.equal(h.dataset.rankingRestoring,undefined,src);
    assert.match(h.status.textContent,/默认排行|公共排行/);
  }
});
test('a stalled entry module cannot mask public city links indefinitely',async()=>{
  const h=await startupFixture({records:{'nomads-trip-month-v1':'10'}});
  assert.equal(h.timers.length,1);
  assert.ok(h.timers[0].delay<=10000);
  h.timers[0].callback();
  assert.equal(h.dataset.rankingRestoring,undefined);
  assert.match(h.status.textContent,/刷新/);
});
test('the independent watchdog leaves a successfully restored ranking alone',async()=>{
  const h=await startupFixture({records:{'nomads-trip-month-v1':'10'}});
  assert.equal(h.timers.length,1);
  delete h.dataset.rankingRestoring;h.status.hidden=true;h.status.textContent='ready';
  h.timers[0].callback();assert.equal(h.status.hidden,true);assert.equal(h.status.textContent,'ready');
});
