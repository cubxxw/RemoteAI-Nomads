import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import {mountedRequest} from '../src/site-path.js';
import {shell} from '../src/render.js';
import {withPlanMonth} from '../public/modules/trip-state.js';
import {countryHref,renderCountryPreview} from '../public/modules/country-map.js';

const site = 'https://roamorrow.com/nomads';
const context = {waitUntil() {}};

test('only the Worker shares cached documents, before the proxy negotiates compression', async () => {
  for (const [method,policy] of [
    ['GET','public, max-age=0, s-maxage=300'],
    ['GET','public, max-age=14400, s-maxage=300'],
    ['HEAD','s-maxage=300, public, max-age=14400'],
  ]) {
    const source = new Response(method === 'HEAD' ? null : '清迈', {headers:{
      'Content-Type':'text/html; charset=utf-8', 'Cache-Control':policy,
      'Vary':'Origin', 'X-Robots-Tag':'index, follow'
    }});
    const response = await mountedRequest(new Request(site+'/', {method}), {SITE_ORIGIN:site}, context, () => source);
    assert.equal(source.headers.get('Cache-Control'),policy);
    assert.equal(response.headers.get('Cache-Control'),'private, max-age=0, must-revalidate');
    assert.equal(response.headers.get('Vary'),'Origin, Accept-Encoding');
    assert.equal(response.headers.get('X-Robots-Tag'),'index, follow');
    assert.equal(await response.text(),method === 'HEAD' ? '' : '清迈');
  }
});

test('mounted snapshots negotiate encoding once and private responses keep their policy', async () => {
  for (const [rule,expected] of [
    ['public, max-age=0, s-maxage=60','private, max-age=0, must-revalidate'],
    ['no-store','no-store'],['public, max-age=60','public, max-age=60'],
  ]) {
    const response = await mountedRequest(new Request(site+'/api/rankings'), {SITE_ORIGIN:site}, context,
      () => Response.json([], {headers:{'Cache-Control':rule,'Vary':'accept-encoding'}}));
    assert.equal(response.headers.get('Cache-Control'),expected);
    assert.equal(response.headers.get('Vary'),'accept-encoding');
  }
});

test('mounted release endpoint stays inside the public namespace without redirecting', async () => {
  const response = await worker.fetch(new Request('https://nomads.cubxxw.com/nomads/release.json'), {
    PREVIEW: 'false', SITE_ORIGIN: site, RELEASE_ID: 'mount-test',
  }, context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).release_id, 'mount-test');
});

test('mounted HTML links and canonical home resolve under Nomads, not the main product', () => {
  const html = shell({title: '城市排行', description: '选城', body: '<a href="/cities/chiang-mai/?month=11">清迈</a><a href="https://example.com/a">来源</a>', env: {PREVIEW: 'false', SITE_ORIGIN: site}, indexable: true});
  assert.match(html, /rel="canonical" href="https:\/\/roamorrow\.com\/nomads"/);
  assert.match(html, /href="\/nomads\/cities\/chiang-mai\/\?month=11"/);
  assert.match(html, /src="\/nomads\/app\.js"/);
  assert.match(html, /href="https:\/\/example\.com\/a"/);
  assert.doesNotMatch(html, /(?:href|src|action)="\/(?!nomads(?:\/|"))/);
});

test('mounted static resources reach the asset binding at their original path', async () => {
  const response = await worker.fetch(new Request('https://nomads.cubxxw.com/nomads/app.js?v=2'), {
    SITE_ORIGIN: site, PREVIEW: 'false', ASSETS: {async fetch(request) {
      const url = new URL(request.url);
      return new Response(url.pathname + url.search, {headers: {'Content-Type': 'text/javascript'}});
    }},
  }, context);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '/app.js?v=2');
});

test('repeat visits reuse only successful JS for the current production release', async () => {
  const id = 'nomads-0123456789abcdef';
  const file = '/client/'+id+'/modules/workday.js';
  for (const [url, status, preview, reuse] of [
    [file,200,'false',true], [file,404,'false',false], [file,200,'true',false],
    [file.replace('0123','aaaa'),200,'false',false], ['/app.js',200,'false',false],
  ]) {
    const env = {SITE_ORIGIN:site, RELEASE_ID:id, PREVIEW:preview, ASSETS:{
      fetch:() => new Response('export {}', {status,headers:{'Cache-Control':'no-cache','Content-Type':'text/javascript'}})
    }};
    const response = await worker.fetch(new Request(site+url),env,context);
    assert.equal(response.headers.get('Cache-Control'),reuse ? 'private, max-age=86400' : 'no-cache');
    assert.equal(response.status,status);
    assert.equal(await response.text(),'export {}');
  }
});

test('legacy redirects retain deep paths and shared filters after cutover is enabled', async () => {
  const response = await worker.fetch(new Request('https://nomads.cubxxw.com/cities/chiang-mai/?month=11&budget=8000'), {
    SITE_ORIGIN: site, PREVIEW: 'false', LEGACY_REDIRECT: 'true',
  }, context);
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('Location'), 'https://roamorrow.com/nomads/cities/chiang-mai/?month=11&budget=8000');
  assert.equal(response.headers.get('Cache-Control'),'no-store');
});

test('open legacy tabs retain their agent session until they move to the new site',async()=>{
 const env={SITE_ORIGIN:site,PREVIEW:'false',LEGACY_REDIRECT:'true',PUBLIC_AGENT:'true',AGENT_BRIDGE_SECRET:'fixture-secret',NOMAD_AGENT:{idFromName(name){return name;},get(){return {async fetch(){return Response.json({ready:true});}};}}};
 const response=await worker.fetch(new Request('https://nomads.cubxxw.com/api/agent/status',{headers:{Origin:'https://nomads.cubxxw.com'}}),env,context);
 assert.equal(response.status,200);assert.match(response.headers.get('Set-Cookie'),/Path=\/api\/agent\//);
});

test('compatibility stage keeps the legacy release endpoint working before cutover', async () => {
  const response = await worker.fetch(new Request('https://nomads.cubxxw.com/release.json'), {
    SITE_ORIGIN: site, PREVIEW: 'false', RELEASE_ID: 'compatibility', LEGACY_REDIRECT: 'false',
  }, context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).release_id, 'compatibility');
});

test('agent status uses the public origin and scopes its cookie to the mounted API', async () => {
  const env = {SITE_ORIGIN: site, PREVIEW: 'false', PUBLIC_AGENT: 'true', AGENT_BRIDGE_SECRET: 'fixture-secret',
    NOMAD_AGENT: {idFromName(name) {return name;}, get() {return {async fetch() {return Response.json({ready: true});}};}},
  };
  const response = await worker.fetch(new Request('https://nomads.cubxxw.com/nomads/api/agent/status', {headers: {Origin: 'https://roamorrow.com'}}), env, context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ready, true);
  assert.match(response.headers.get('Set-Cookie'), /Path=\/nomads\/api\/agent\//);
  const denied = await worker.fetch(new Request('https://nomads.cubxxw.com/nomads/api/agent/status', {headers: {Origin: 'https://other.example'}}), env, context);
  assert.equal(denied.status, 403);
});

test('mounted canonical redirects keep their prefix and do not change the query', async () => {
  const response = await worker.fetch(new Request('https://nomads.cubxxw.com/nomads/cities/chiang-mai?month=11'), {
    SITE_ORIGIN: site, PREVIEW: 'false',
  }, context);
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('Location'), 'https://roamorrow.com/nomads/cities/chiang-mai/?month=11');
});

test('client-generated journey and country links stay mounted with or without a selected month', () => {
  const previous = globalThis.document;
  globalThis.document = {documentElement: {dataset: {nomadsBase: '/nomads'}}};
  try {
    assert.equal(withPlanMonth('/cities/chiang-mai/', 11), '/nomads/cities/chiang-mai/?month=11');
    assert.equal(withPlanMonth('/cities/chiang-mai/', null), '/nomads/cities/chiang-mai/');
    assert.equal(withPlanMonth('/nomads/cities/chiang-mai/', 11), '/nomads/cities/chiang-mai/?month=11');
    assert.equal(countryHref('TH'), '/nomads/countries/th/');
    const city = {slug: 'chiang-mai', name: '清迈', countryCode: 'TH', lat: 18.79, lon: 98.98, rank: 1};
    const html = renderCountryPreview({code: 'TH', name: '泰国', nameEn: 'Thailand', cities: [city], visible: [city]});
    assert.match(html, /href="\/nomads\/cities\/chiang-mai\/"/);
  } finally {if (previous === undefined) delete globalThis.document; else globalThis.document = previous;}
});

test('legacy local-data export stays available after public URLs move',async()=>{
  const env={SITE_ORIGIN:site,PREVIEW:'false',LEGACY_REDIRECT:'true',ASSETS:{async fetch(request){return new Response(new URL(request.url).pathname,{headers:{'Content-Type':'text/html'}});}}};
  const response=await worker.fetch(new Request('https://nomads.cubxxw.com/local-data/'),env,context);
  assert.equal(response.status,200);assert.equal(await response.text(),'/local-data.html');
  assert.match(response.headers.get('X-Robots-Tag'),/noindex/);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
});

test('legacy lazy modules and map data remain same-origin after the public-page redirect is enabled',async()=>{
 const env={SITE_ORIGIN:site,PREVIEW:'false',LEGACY_REDIRECT:'true',ASSETS:{async fetch(request){return new Response(new URL(request.url).pathname);}}};
 for(const path of ['/modules/agent-ui.js','/map/world.json','/places/chiang-mai.json']){
  const response=await worker.fetch(new Request('https://nomads.cubxxw.com'+path),env,context);
  assert.equal(response.status,200);assert.equal(await response.text(),path);
 }
});

test('legacy HTTP compatibility redirects to HTTPS without repeating the same URL',async()=>{
 const response=await worker.fetch(new Request('http://nomads.cubxxw.com/cities/chiang-mai/?month=11'),{SITE_ORIGIN:site,PREVIEW:'false',LEGACY_REDIRECT:'false'},context);
 assert.equal(response.status,308);assert.equal(response.headers.get('Location'),'https://nomads.cubxxw.com/cities/chiang-mai/?month=11');
});


test('lazy application modules resolve below the public mount', async () => {
  const {readFile}=await import('node:fs/promises');
  const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
  const modules=[...source.matchAll(/import\(['"]([^'"]+)['"]\)/g)].map(match=>match[1]);
  assert.ok(modules.length>=3);
  for(const path of modules) assert.ok(new URL(path,site+'/app.js').pathname.startsWith('/nomads/'),'mounted lazy module: '+path);
});

test('production proxy suppresses injected analytics and streams HTML in a supported encoding only', async()=>{
  for(const [method,accept,original,gzip] of [
    ['GET','br, gzip',undefined,true],['GET','identity',undefined,false],['GET','gzip, br','identity',false],
    ['GET','gzip','gzip;q=0, br, zstd',false],['GET','gzip','',false],['GET','br','GZip; q=0.2',true],
    ['HEAD','gzip',undefined,true],['GET','gzip','gzip;q=0.00',false],
  ]) {
    const request=new Request(site+'/?month=1',{method,headers:{'Accept-Encoding':accept}});
    if(original!==undefined)Object.defineProperty(request,'cf',{value:{clientAcceptEncoding:original}});
    const response=await mountedRequest(request,{SITE_ORIGIN:site,PREVIEW:'false'},context,()=>new Response(
      method==='HEAD'?null:'清迈',{headers:{'Content-Type':'text/html','Cache-Control':'no-store'}}));
    assert.equal(response.headers.get('cache-control'),'no-store, no-transform');
    assert.equal(response.headers.get('Content-Encoding'),gzip?'gzip':null);
    assert.equal(response.headers.get('Vary'),'Accept-Encoding');
    if(method==='HEAD')assert.equal(response.body,null);
    else assert.equal(gzip?await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text():await response.text(),'清迈');
  }
});

test('only styles from this release with the correct MIME type can skip revalidation',async()=>{
  const version='nomads-a1b2c3d4e5f67890';
  for(const [url,type,cache] of [
    ['/style.css?v='+version,'text/css',true],['/city.css?v='+version,'text/html',false],
    ['/city.css?v=nomads-1111111111111111','text/css',false],['/style.css','text/css',false],
    ['/vendor/leaflet/leaflet.css?v='+version,'text/css; charset=UTF-8',true]
  ]){
    const env={SITE_ORIGIN:site,PREVIEW:'false',RELEASE_ID:version,ASSETS:{
      fetch:req=>new Response(new URL(req.url).pathname,{headers:{'Content-Type':type}})
    }};
    const html=shell({env,title:'test',body:''});
    assert.ok(html.includes('href="/nomads/nomads-frame.css?v='+version+'"'));
    assert.ok(!html.includes('/nomads/style.css'));
    const response=await mountedRequest(new Request(site+url),env,context);
    assert.equal(response.headers.get('Cache-Control'),cache?'private, max-age=86400':null);
    assert.equal(await response.text(),url.split('?')[0]);
  }
});
