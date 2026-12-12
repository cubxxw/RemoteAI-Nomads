import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import worker from '../src/worker.js';
import {validateConfig,verifyRelease} from '../scripts/verify-december.mjs';

const origin='https://roamorrow.com/nomads';
const dbFile=new URL('../.data/release/published.sqlite',import.meta.url);
const id='nomads-1234567812345678';
test('the December publisher rejects the example account, wrong D1 and incorrect site mount',async()=>{
  const config=JSON.parse(await readFile(new URL('../wrangler.production.example.jsonc',import.meta.url)));
  config.vars.SITE_ORIGIN=origin;
  config.routes[0].pattern='nomads.cubxxw.com';
  assert.throws(()=>validateConfig(config));
  config.account_id='1'.repeat(32);
  assert.throws(()=>validateConfig(config));
  config.d1_databases[0].database_id='12345678-1234-1234-1234-123456789012';
  validateConfig(config);
  config.vars.SITE_ORIGIN='https://nomads.example.com';
  assert.throws(()=>validateConfig(config));
});

test('the mounted release probe accepts the real SSR result and rejects a stale Worker or failed health check',
  {skip:!existsSync(dbFile)},async()=>{
  const db=new DatabaseSync(dbFile,{readOnly:true});
  const prepare=(sql,args=[])=>({
    bind(...v){return prepare(sql,v)},
    async first(){return db.prepare(sql).get(...args)||null},
    async all(){return {results:db.prepare(sql).all(...args)}}
  });
  const env={DB:{prepare},SITE_ORIGIN:origin,PREVIEW:'false',RELEASE_ID:id,WORKER_VERSION:{id:'test-version'},
    ASSETS:{async fetch(request){
      const p=new URL(request.url).pathname;
      if(p!=='/images/editorial/work-by-the-lake.webp')return new Response('Not found',{status:404});
      return new Response(await readFile(new URL('../public'+p,import.meta.url)),{headers:{'Content-Type':'image/webp'}});
    }}
  };
  const original=globalThis.caches;
  globalThis.caches={default:{async match(){},async put(){}}};
  try{
    const fetchLocal=url=>worker.fetch(new Request(url),env,{waitUntil(){}});
    const result=await verifyRelease(id,fetchLocal);
    assert.equal(result.budgetMatches,25);
    await assert.rejects(verifyRelease('nomads-aaaaaaaaaaaaaaaa',fetchLocal),/Worker release mismatch/);
    await assert.rejects(verifyRelease(id,url=>url.endsWith('/healthz')?new Response('Unavailable',{status:503}):fetchLocal(url)),/503/);
  }finally{db.close();globalThis.caches=original;}
});
