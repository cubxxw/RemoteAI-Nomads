import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {buildRankPhotos} from '../scripts/rank-photos.mjs';
import {observeRankPhotos} from '../public/modules/photo-fallback.js';
import {releaseScripts} from '../src/site-path.js';

test('only published photos get small card renditions, leaving the originals intact',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'nomads-card-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  for(const sub of ['images','published-pages','rank-photos'])await mkdir(join(dir,sub));
  const original=new URL('../public/images/city-da-nang.webp',import.meta.url);
  const file=join(dir,'images/city-da-nang.webp');
  await copyFile(original,file);
  await writeFile(join(dir,'rank-photos/city-removed.webp'),'stale');
  await writeFile(join(dir,'published-pages/rankings.json'),JSON.stringify([
    {photo:'/images/city-da-nang.webp'}, {photo:null}, {photo:'https://example.com/a.webp'},
  ]));
  await buildRankPhotos(dir);
  assert.deepEqual(await readdir(join(dir,'rank-photos')),['city-da-nang.webp']);
  const card=await readFile(join(dir,'rank-photos/city-da-nang.webp'));
  assert.equal((await sharp(card).metadata()).width,480);
  assert.ok(card.length<30000);
  assert.ok((await readFile(file)).equals(await readFile(original)));
  const markup='<div id="ranking-list"></div>';
  const env={SITE_ORIGIN:'https://example.org/nomads',RELEASE_ID:'nomads-0123456789abcdef'};
  assert.equal(releaseScripts(markup,{}),markup);
  const published=releaseScripts(markup,env);
  assert.match(published,/data-card-photos/);
  assert.equal(releaseScripts(published,env),published);
});

test('a pending photo cannot start during navigation and can resume on cancellation',t=>{
  const win=new EventTarget();
  win.navigation=new EventTarget();
  let notify,loaded;
  globalThis.window=win;
  globalThis.IntersectionObserver=class {
    constructor(callback){notify=callback;}
    disconnect(){}
    observe(){}
    unobserve(){}
  };
  t.after(()=>{delete globalThis.window;delete globalThis.IntersectionObserver;});
  t.mock.timers.enable({apis:['setTimeout']});
  const image={src:'/nomads/images/city-da-nang.webp',getAttribute(k){return this[k];},setAttribute(k,v){this[k]=v;}};
  const link={querySelector:()=>source,replaceChildren:el=>{loaded=el.src;}};
  const source={content:{firstElementChild:image},parentElement:link};
  const refresh=observeRankPhotos({querySelectorAll:()=>[source],contains:()=>true,hasAttribute:()=>true});
  const enter=()=>notify([{target:link,isIntersecting:true}]);
  refresh();
  enter();
  const ctl=new AbortController();
  win.navigation.dispatchEvent(Object.assign(new Event('navigate'),{destination:{sameDocument:false},signal:ctl.signal}));
  win.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:false}));
  enter();
  t.mock.timers.tick(500);
  assert.equal(loaded,undefined);
  ctl.abort();
  enter();
  t.mock.timers.tick(500);
  assert.equal(loaded,'/nomads/rank-photos/city-da-nang.webp');
});

test('a new link outside the list gets a fresh pause after history restoration',t=>{
  const win=new EventTarget();
  globalThis.window=win;
  globalThis.location=new URL('https://example.org/nomads/');
  t.after(()=>{delete globalThis.window;delete globalThis.location;});
  t.mock.timers.enable({apis:['setTimeout']});
  let refreshes=0;
  observeRankPhotos({querySelectorAll(){refreshes++;return [];}});
  const leave=()=>{
    const click=new Event('click');
    Object.defineProperty(click,'target',{value:{closest:()=>({getAttribute:key=>key==='href'?'/nomads/cities/da-nang/':null})}});
    win.dispatchEvent(click);
  };
  leave();
  t.mock.timers.tick(10000);
  win.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));
  assert.equal(refreshes,1);
  leave();
  t.mock.timers.tick(3000);
  assert.equal(refreshes,1);
  t.mock.timers.tick(9000);
  assert.equal(refreshes,2);
});
