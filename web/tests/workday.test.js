import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkMeeting, desks, roomQuestion, timeLabel} from '../public/modules/workday.js';
import {rankCities, parseState} from '../public/modules/ranking.js';
import {januaryExample} from '../scripts/readme-discovery.mjs';
import {workday} from '../src/workday.js';
import {rainFeature} from '../src/rain-feature.js';
import {mountMarkup} from '../public/modules/site-path.js';
import {monthlyReference} from '../public/modules/budget-currency.js';

const catalog = JSON.parse(await readFile(new URL('../public/published-pages/rankings.json', import.meta.url)));
const [real, enosta, space, settlements] = desks;

test('a weekday day pass must cover both ends of the local meeting',()=>{
  assert.deepEqual(desks.map(d=>checkMeeting(d,1200,30).fits),[true,false,true,false]);
  assert.equal(checkMeeting(real,540,30).fits,false);
  assert.equal(checkMeeting(real,600,30).fits,true);
  assert.equal(checkMeeting(settlements,1200,30).local,'20:00–20:30');
  assert.equal(checkMeeting(enosta,1140,30).note,'散会即关门，不能超时');
  assert.equal(checkMeeting(enosta,1170,30).fits,false);
  assert.equal(checkMeeting(space,1200,60).fits,true);
  assert.equal(checkMeeting(space,1200,90).note,'散会前 30 分钟关门');
  assert.equal(timeLabel(1440),'24:00');
  assert.equal(checkMeeting(settlements,1320,120).local,'22:00–24:00');
});

test('every offered meeting stays on the same local date, with midnight as the last end',()=>{
  for(const desk of desks) for(let start=480;start<=1320;start+=30) for(const duration of [30,60,90,120]){
    const result = checkMeeting(desk,start,duration);
    assert.match(result.local,/^\d\d:(00|30)–\d\d:(00|30)$/);
    assert.equal(result.fits,start>=desk.open+desk.behind && start+duration<=desk.close+desk.behind);
    assert.ok(roomQuestion(result.local).includes(result.local+' local time'));
  }
});

test('the public snapshot, first screen, README and no-script fallback agree',()=>{
  const readme = januaryExample(catalog);
  const page = mountMarkup(rainFeature(catalog)+workday(catalog),'/nomads');
  for (const desk of desks) {
    const price = monthlyReference(catalog.find(c=>c.slug===desk.slug).budget,'CNY');
    for (const term of [price,desk.name,desk.url,desk.price]) {
      assert.ok(page.includes(term),term);
      assert.ok(readme.includes(term),term);
    }
  }
  assert.equal(page.match(/data-fits="true"/g).length,2);
  assert.match(page,/19:00–19:30 local time/);
  assert.match(page,/src="\/nomads\/modules\/workday-ui.js"/);
  assert.match(page,/href="\/nomads\/compare\/chiang-mai-vs-da-nang\/\?month=1" data-fixed-month/);
  assert.match(readme,/成都、厦门/);
  assert.match(readme,/雨天 2\/93[\s\S]*雨天 56\/93/);
  const url = new URL('https://roamorrow.com/nomads/?budget=6000&budgetCurrency=CNY&month=1');
  assert.ok(readme.includes(`${rankCities(catalog,parseState(url)).length} 城](${url})`));
  url.searchParams.set('recommendedOnly','1');
  assert.ok(readme.includes(`${rankCities(catalog,parseState(url)).length} 城](${url})`));
  assert.doesNotMatch(workday([]),/¥0/);
  for (const slug of ['penang','chiang-mai','da-nang']) {
    assert.throws(()=>januaryExample(catalog.filter(c=>c.slug!==slug)),/示例/);
  }
});

test('day counts follow the chosen month on cards without changing the catalog',async()=>{
  const {withRainCounts} = await import('../src/rain-feature.js');
  const {renderSeasonSummary} = await import('../public/modules/ranking-seasons.js');
  const data = withRainCounts(catalog);
  assert.equal(data.filter(c=>c.rainCounts).length,16);
  const city = data.find(c=>c.slug==='da-nang');
  assert.match(renderSeasonSummary(city,1),/data-frequent="true">日降水 ≥ 1 mm · 56\/93 天/);
  assert.match(renderSeasonSummary(city,8),/48\/93 天/);
  assert.match(renderSeasonSummary(city,2),/\/85 天/);
  assert.ok(!catalog.some(c=>c.rainCounts));
  assert.match(roomQuestion('19:00–19:30','zh'),/19:00–19:30.*丢包率/);
});

test('a failed catalog photo retries its own thumbnail only once',async()=>{
  const {installPhotoFallback} = await import('../public/modules/photo-fallback.js');
  let error, replacement;
  const doc = {
    addEventListener(event,fn){ if (event==='error') error=fn; },
    createElement(){ return {setAttribute(){},append(){}}; },
  };
  const img = {
    tagName:'IMG',dataset:{},src:'/nomads/rank-photos/city-goa.webp',
    getAttribute(key){return this[key];},setAttribute(key,value){this[key]=value;},
    removeAttribute(key){delete this[key];},closest(){return true;},
    replaceWith(node){replacement=node;},
  };
  installPhotoFallback(doc);
  error({target:img});
  assert.equal(img.src,'/nomads/images/city-goa.webp');
  error({target:img});
  assert.equal(img.src,'/nomads/images/city-goa.thumb.webp');
  assert.equal(replacement,undefined);
  error({target:img});
  assert.ok(replacement);
  assert.equal(img.src,undefined);
});

test('a city handoff keeps saved ranking filters and validates the desk and time separately',async()=>{
  const {workdayLink}=await import('../public/modules/workday.js');
  const {restorePreference,PREFERENCE_KEY}=await import('../public/modules/rank-controls.js');
  const storage={getItem:key=>key===PREFERENCE_KEY?JSON.stringify({version:1,query:'month=1&budget=6000&budgetCurrency=CNY'}):null};
  const {ranking,params}=workdayLink('https://roamorrow.com/nomads/?desk=penang&call=540#workday');
  assert.equal(params.toString(),'desk=penang&call=540');
  assert.equal(ranking.search,'');
  const restored=restorePreference(ranking,storage);
  assert.equal(restored.budget,6000);
  assert.equal(restored.month,1);
  assert.equal(restored.budgetCurrency,'CNY');
  const direct=workdayLink('https://roamorrow.com/nomads/?desk=da-nang&month=9&call=1380#workday');
  assert.equal(restorePreference(direct.ranking,storage).month,9);
  assert.equal(direct.params.toString(),'desk=da-nang');
  const shared=workdayLink('https://roamorrow.com/?desk=penang&call=570&roomLang=zh&callMinutes=90&fitsOnly=1#workday');
  assert.equal(shared.ranking.search,'');
  assert.equal(shared.params.toString(),'desk=penang&call=570&callMinutes=90&roomLang=zh&fitsOnly=1');
  assert.equal(workdayLink('https://roamorrow.com/?desk=other&call=540').params.size,0);
});

test('a half-hour URL and a longer meeting keep their meaning on the city page',async()=>{
  const {linkedMeeting,localRange,exampleDate}=await import('../public/modules/workday.js');
  const {meetingTime,timeDifference}=await import('../public/modules/city-ui.js');
  const url='https://roamorrow.com/nomads/cities/da-nang/?month=1&desk=da-nang&call=1170&callMinutes=90&roomLang=zh#work';
  assert.equal(linkedMeeting(url,'penang'),null);
  const meeting=linkedMeeting(url,'da-nang');
  assert.deepEqual(meeting,{hour:19.5,duration:90,lang:'zh'});
  assert.equal(exampleDate('2026-12-29',1),'2027-01-04');
  const date='2027-01-04',zone='Asia/Ho_Chi_Minh';
  const result=meetingTime(date,meeting.hour,zone);
  assert.equal(localRange(result.time,meeting.duration),'18:30–20:00');
  assert.equal(timeDifference(date,zone,meeting.hour),'比北京慢 1 小时');
  assert.equal(checkMeeting(space,1170,90).note,'散会即关门，不能超时');
  assert.equal(localRange('23:30',90),null);
});

test('a weekend at month end never shifts the example into the next month',async()=>{
  const {exampleDate}=await import('../public/modules/workday.js');
  for(const day of ['2027-01-30','2027-01-31']) assert.equal(exampleDate(day,1),'2027-01-29');
  assert.equal(exampleDate('2027-12-31',1),'2028-01-04');
  assert.equal(exampleDate('2027-01-02',1),'2027-01-04');
});

test('sharing an edited city day pass reproduces the same date, time and outcome without storage',async()=>{
  const {meetingLink,linkedMeeting}=await import('../public/modules/workday.js');
  const base='https://roamorrow.com/nomads/cities/da-nang/?month=1#work';
  const original={hour:19.5,duration:90,lang:'zh',date:'2027-01-12'};
  const href=meetingLink(base,'da-nang',original);
  assert.equal(new URL(href).hash,'#work');
  assert.equal(new URL(href).searchParams.get('month'),'1');
  assert.deepEqual(linkedMeeting(href,'da-nang'),original);
  assert.equal(linkedMeeting(href.replace('2027-01-12','2027-02-31'),'da-nang').date,undefined);
  assert.equal(linkedMeeting(href.replace('1170','1171'),'da-nang'),null);
  for (const hour of [0,8.5,19.5,23.5]){
    const m=linkedMeeting(meetingLink(href,'da-nang',{...original,hour,date:null}),'da-nang');
    assert.equal(m.hour,hour);assert.equal(m.date,undefined);
  }
});

test('retain the recommendation filter and budget, including historical USD links, and clear stale choices',async()=>{
  const {applyRankingContext,meetingRange}=await import('../public/modules/workday.js');
  const target=new URL('https://nomads.test/?desk=da-nang#workday');
  applyRankingContext(target,{budget:6000,budgetCurrency:'CNY',recommendedOnly:'1',rent:1200});
  assert.equal(target.search,'?desk=da-nang&recommendedOnly=1&budget=6000&budgetCurrency=CNY');
  applyRankingContext(target,{budget:'900'});
  assert.equal(target.search,'?desk=da-nang&budget=900&budgetCurrency=USD');
  for(const budget of [null,0,-50,NaN,1e12,'junk']){
    applyRankingContext(target,{budget});
    assert.equal(target.search,'?desk=da-nang');
  }
  assert.equal(meetingRange('23:30',90),'23:30–次日 01:00');
  assert.equal(meetingRange('18:30',90),'18:30–20:00');
});
