import test from 'node:test';
import assert from 'node:assert/strict';
import {arrivalCash, deskRecord} from '../public/modules/stay-tools.js';
import {correction} from '../src/stay-tools.js';

test('amount due today and housing cost keep deposits, later bills and missing quotes separate',()=>{
  assert.deepEqual(arrivalCash({rent:'15000',deposit:'15000',fee:'0',bills:'200'}),{
    due:30000,cost:15200,missing:[],invalid:false
  });
  assert.deepEqual(arrivalCash({rent:'15000',deposit:'15000'}),{
    due:null,cost:null,missing:['入住杂费','另付水电等'],invalid:false
  });
  assert.equal(arrivalCash({rent:20,fee:0,deposit:0}).due,20);
  assert.equal(arrivalCash({rent:20,fee:0,bills:0}).cost,20);
  assert.equal(arrivalCash({rent:0,fee:0,deposit:0,bills:0}).due,0);
  assert.equal(arrivalCash({rent:0.1,fee:0.2,deposit:0}).due,0.3);
  for (const bad of ['-1',' ', '1e1000','bad',0.123,'1234567890123456']) {
    assert.equal(arrivalCash({rent:bad,deposit:0,fee:0}).invalid,true);
  }
});
test('an observation describes only this desk, time, and measured fields',()=>{
  const record=deskRecord('岘港',{date:'2026-12-28',time:'19:30',spot:'房间书桌',network:'Wi-Fi',upload:'0',loss:'0',noise:'偶有车声'});
  assert.match(record,/当地 2026-12-28 19:30/);
  assert.match(record,/上传 0 Mbps/);assert.match(record,/丢包 0%/);
  assert.match(record,/偶有车声/);
  assert.match(deskRecord('清迈',{}),/上传 未测/);
  assert.match(deskRecord('清迈',{}),/丢包 未测/);
  assert.equal(deskRecord('清迈',{loss:101}),null);
  assert.equal(deskRecord('清迈',{upload:-1}),null);
});
test('correction opens a prefilled public draft, not a post or user-specific URL',()=>{
  const link=correction('岘港','Space A','250,000 越南盾','https://spacea-danang.com/pricing/','2026-12-29');
  assert.ok(!link.includes('<form'));
  const url=new URL(link.match(/href="([^"]+)"/)[1].replaceAll('&amp;','&'));
  assert.equal(url.origin+url.pathname,'https://github.com/cubxxw/RemoteAI-Nomads/issues/new');
  for(const label of ['岘港','Space A','250,000 越南盾','https://spacea-danang.com/pricing/','2026-12-29'])assert.ok(url.searchParams.get('body').includes(label));
  assert.doesNotMatch(link,/budgetCurrency|roomLang|callMinutes/);
});
