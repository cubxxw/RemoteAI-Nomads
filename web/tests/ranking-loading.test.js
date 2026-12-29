import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker from '../src/worker.js';
import {rankingPageFromData} from '../src/rank-pages.js';
import {shell} from '../src/render.js';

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
    assert.match(detail,/InterVariable/);
  }
});

test('missing pages do not preload the ranking client',async()=>{
  const result=await worker.fetch(new Request('https://nomads.cubxxw.com/nomads/no-such-city/'),{
    PREVIEW:'true',SITE_ORIGIN:'https://roamorrow.com/nomads',
  },{waitUntil(){}});
  assert.equal(result.status,404);
  assert.doesNotMatch(await result.text(),/modulepreload/);
});
