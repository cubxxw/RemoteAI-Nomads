import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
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
  for(const base of ['','/nomads']){
    const render=path=>shell({env:{SITE_ORIGIN:'https://example.org'+base},path,title:'选城',description:'',body:''});
    const head=render('/').split('</head>')[0];
    const hints=Array.from(head.matchAll(/rel="modulepreload" href="([^"]+)"/g),m=>m[1]);
    assert.deepEqual(hints.sort(),[...files].map(file=>base+'/'+file.slice(root.href.length)).sort());
    assert.doesNotMatch(head,/InterVariable|agent-ui\.js|share-render\.js/);
    const detail=render('/cities/da-nang/');
    assert.doesNotMatch(detail,/modulepreload/);
    assert.match(detail,/InterVariable/);
  }
});
