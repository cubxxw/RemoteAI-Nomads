import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {clusterPlaces} from '../public/modules/place-clusters.js';

test('nearby cafés cannot displace a workspace, including across cell edges',()=>{
  const cafe={kind:'cafe',x:47,y:47},work={kind:'coworking',x:48,y:48};
  const groups=clusterPlaces([cafe,work],p=>p);
  assert.equal(groups.length,1);
  assert.equal(groups[0].anchor,work);
  assert.deepEqual(groups[0].items,[work,cafe]);
  assert.equal(clusterPlaces([cafe,work],p=>({x:p.x*64,y:p.y*64})).length,2);
  assert.equal(clusterPlaces([cafe,work],()=>({x:0,y:0}))[0].items.length,2);
  assert.deepEqual(clusterPlaces([],p=>p),[]);
});

test('the Da Nang map retains every place once, with non-overlapping anchors',async()=>{
  const {places}=JSON.parse(await readFile(new URL('../public/places/da-nang.json',import.meta.url)));
  for(const kind of ['all','coworking','cafe']){
    const selected=places.filter(p=>kind==='all'||kind===p.kind);
    const groups=clusterPlaces(selected,p=>({x:p.lon*5800,y:p.lat*6100}));
    assert.deepEqual(groups.flatMap(g=>g.items.map(p=>p.id)).sort(),selected.map(p=>p.id).sort());
    for(const [i,g] of groups.entries()){
      if(g.items.some(p=>p.kind==='coworking'))assert.equal(g.anchor.kind,'coworking');
      for(const h of groups.slice(i+1))assert.ok(Math.max(Math.abs(g.x-h.x),Math.abs(g.y-h.y))>=48);
    }
  }
});
