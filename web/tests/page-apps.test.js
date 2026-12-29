import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {shell} from '../src/render.js';
import {releaseScripts,mountedRequest} from '../src/site-path.js';

const version='nomads-1234567812345678';
const cases={
  ranking:'<div id="ranking-root"></div><script type="module" src="/modules/workday-ui.js"></script>',
  city:'<article id="city-guide"></article><script type="module" src="/modules/city-ui.js"></script><script type="module" src="/modules/city-places.js"></script><script type="module" src="/modules/city-profile-invitation.js"></script>',
};
for (const [page,body] of Object.entries(cases)) {
  test(page+' has one versioned entry, including mounted offline snapshots', async()=>{
    for (const base of ['', '/nomads']) {
      const env={SITE_ORIGIN:'https://example.com'+base,RELEASE_ID:version,PREVIEW:'false',PAGE_APPS:'true'};
      const render=env=>shell({env,body,ranking:page==='ranking',title:'Test',description:'Test'});
      const html=render(env);
      const path=base+'/client/'+version+'/'+page+'-app.js';
      assert.deepEqual([...html.matchAll(/<script [^>]*src="([^"]+)"/g)].map(m=>m[1]),[path]);
      assert.doesNotMatch(html,/modulepreload/);
      assert.equal(releaseScripts(html,env),html);
      const raw=render({SITE_ORIGIN:env.SITE_ORIGIN});
      assert.match(raw,/modulepreload/);
      assert.ok(releaseScripts(raw,env).includes('src="'+path+'"'));
      assert.match(render({...env,PAGE_APPS:undefined}),/modulepreload/);
      const asset=await mountedRequest(new Request('https://example.com'+path),{...env,ASSETS:{
        async fetch(r){return new Response(new URL(r.url).pathname,{headers:{'Content-Type':'text/javascript'}});}
      }});
      assert.equal(await asset.text(),'/'+page+'-app.js');
      assert.equal(asset.headers.get('Cache-Control'),'private, max-age=86400');
    }
  });
}

test('unknown layouts and missing entry points retain the original modules',()=>{
  const env={SITE_ORIGIN:'https://example.com',RELEASE_ID:version,PAGE_APPS:'true'};
  const head='<script src="/app.js" type="module"></script>';
  for(const part of ['<script type="module" src="/modules/city-ui.js"></script>', '<script type="module" src="/modules/compare-ui.js"></script>']){
    const html=releaseScripts(head+part,env);
    assert.ok(html.includes('/'+version+'/app.js'));
    assert.ok(html.includes('/'+version+'/modules/'));
  }
});

test('both bundles keep share rendering and the assistant lazy and inside the mounted release',async()=>{
  const {buildPageApps}=await import('../scripts/page-apps.mjs');
  const apps=await buildPageApps({write:false});
  for(const [page,code] of Object.entries(apps)){
    assert.ok(gzipSync(code).length<50000,page);
    assert.ok(code.includes(page==='city'?'#city-guide':'#ranking-root'));
    const imports=Array.from(code.matchAll(/import\("([^"]+)"\)/g),m=>m[1]);
    for(const path of ['./modules/share-render.js','./modules/agent-ui.js','./vendor/fflate/fflate.mjs'])assert.ok(imports.includes(path),path);
    for(const path of imports)assert.match(path,/^\.\/(?:modules|vendor)\//);
    assert.doesNotMatch(code,/import\("\.\/modules\/(?:share-ui|share-model)\.js"\)/);
    if(page==='ranking')assert.ok(!imports.includes('./modules/rank-ui.js'));
  }
  assert.deepEqual(Object.keys(apps).sort(),['city','ranking']);
});
