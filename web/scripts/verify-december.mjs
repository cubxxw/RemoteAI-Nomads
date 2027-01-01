// The release checks are read-only. The deployment must use the mounted site.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const origin = 'https://roamorrow.com/nomads';
const budget = '/?month=12&recommendedOnly=1&budget=6000&budgetCurrency=CNY';

export function validateConfig(config) {
  assert.equal(config.name, 'remoteai-nomads');
  assert.equal(config.main, 'src/worker.js');
  assert.equal(config.vars.SITE_ORIGIN, origin);
  assert.equal(config.vars.PREVIEW, 'false');
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.assets.directory.replace(/^\.\//,''), 'public');
  assert.ok(config.routes.some(r=>r.pattern==='nomads.cubxxw.com' && r.custom_domain===true));
  assert.match(config.account_id,/^[a-f0-9]{32}$/i);
  assert.doesNotMatch(config.account_id,/^0+$/);
  const db=config.d1_databases.find(db=>db.binding==='DB');
  assert.equal(db.database_name,'remoteai-nomads-production');
  assert.match(db.database_id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i);
  assert.doesNotMatch(db.database_id,/^00000000-0000-0000-0000-00000000000[01]$/);
}

export async function verifyRelease(expected, request=fetch) {
  assert.match(expected,/^nomads-[a-f0-9]{16}$/);
  async function get(path, status=200) {
    const res=await request(origin+path,{redirect:'follow',signal:AbortSignal.timeout(15000),cache:'no-store'});
    assert.equal(res.status,status,path+' HTTP '+res.status);
    if(res.url) assert.ok(res.url===origin || res.url.startsWith(origin+'/'),'Unexpected redirect for '+path);
    return res;
  }
  const release=await (await get('/release.json')).json();
  assert.equal(release.release_id,expected,'Worker release mismatch');
  assert.equal(release.mode,'production');
  assert.ok(release.version_id,'Missing Worker version metadata');
  const health=await (await get('/healthz')).json();
  assert.equal(health.ok,true);
  assert.equal(health.release_id,expected);
  assert.equal(health.cities,350);
  const home=await (await get('/')).text();
  assert.match(home,/id="rank-preset"/);
  assert.match(home,/公开快照 2026\.12\.12/);
  const page=await (await get(budget)).text();
  const amounts=[...page.matchAll(/<strong[^>]*>≈¥([\d,]+)<\/strong><small>CNY \/ 月<\/small>/g)].map(m=>Number(m[1].replaceAll(',','')));
  assert.equal(amounts.length,25,'Unexpected number of CNY results');
  assert.ok(amounts.every(n=>n>0 && n<=6000));
  assert.match(page,/2026-12-11 ECB/);
  assert.match(page,/data-city="chiang-mai"/);
  assert.doesNotMatch(page,/data-city="taipei"/);
  const city=await (await get('/cities/chiang-mai/?month=12')).text();
  assert.match(city,/seasonal-note-title-2026-12/);
  assert.match(city,/30,000 泰铢/);
  const photo=await get('/images/editorial/work-by-the-lake.webp');
  assert.match(photo.headers.get('content-type')||'',/^image\/webp/);
  assert.ok((await photo.arrayBuffer()).byteLength>1000);
  await get('/this-nomads-page-does-not-exist/',404);
  return {release:expected,version:release.version_id,cities:health.cities,budgetMatches:amounts.length};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const json=async path=>JSON.parse(await readFile(path,'utf8'));
  if(process.argv[2]==='--config'){
    validateConfig(await json('wrangler.production.jsonc'));
  }else{
    const {release_id}=await json('.data/deploy/manifest.json');
    for(let attempt=1;attempt<=6;attempt++){
      try{ console.log(await verifyRelease(release_id));break; }
      catch(error){if(attempt===6)throw error;console.warn('Waiting for the mounted release',attempt);await delay(5000);}
    }
  }
}
