import test from 'node:test';
import assert from 'node:assert/strict';
import { renderCityPage, cityCostModel, climateChart } from '../src/city-page.js';
import { planBudget, meetingTime, monthValues, formatAmount, timeDifference } from '../public/modules/city-ui.js';
import { monthlyReference, RANKING_FX } from '../public/modules/budget-currency.js';
import { shell } from '../src/render.js';

test('detail preloads its controls before the photo with matching versioned module URLs',()=>{
  const env={SITE_ORIGIN:'https://roamorrow.com/nomads',RELEASE_ID:'nomads-1234567812345678'};
  const html=shell({...renderCityPage(city,env),env});
  const head=html.split('</head>')[0];
  const prefix='/nomads/client/'+env.RELEASE_ID+'/modules/';
  for(const name of ['city-ui','stay-tools','city-places','workday','trip-state','traveler-budget','budget-currency','city-profile-invitation']){
    assert.ok(head.includes('rel="modulepreload" href="'+prefix+name+'.js"'),name);
  }
  assert.ok(html.includes('src="'+prefix+'city-ui.js"'));
  assert.doesNotMatch(head,/rank-ui\.js|agent-ui\.js|share-render\.js/);
});

const city = {
  id:'city:test', slug:'test-place', name_zh:'测试城市', name_en:'Test Place', country_id:'JP', country_name:'日本', region:'亚洲',
  summary:'城市的简短介绍。', caveat:'先验证真实工作日。', publication_status:'draft', checked_at:'2026-10-18',
  budget_amount:850, budget_currency:'USD', budget_basis:'历史口径未统一', budgetSource:{url:'https://example.com/legacy'},
  photo_url:'/images/city-tokyo.webp', photo_credit:'作者', photo_source:'https://example.com/photo',
  months:[{month:10,suitability:'unknown',evidence_note:''}], climate:[{month:10,mean_c:null,high_c:null,rain_mm:0,source_url:'https://example.com/climate',checked_at:'2026-10-18'}],
  quotes:[], visas:[], ai:[], ranking:{internet:null,safety:0}, location:{timezone:'Asia/Tokyo'}, entry:{label:'需签证',detail:'按个人资格确认。'},
  costs:{observations:[{scope:'national',label:'消费支出',field:'total_consumption',category:'total',amount:173042,currency:'JPY',period:'month',unit:'month',household_size:1,conversion:{amount:7700,currency:'CNY'},observed_at:'2025-12-31'}],sources:[],fx:{USD:{rate:6.68,date:'2026-10-16'},JPY:{rate:0.0445,date:'2026-10-16'}},limitations:[]},
};

test('city climate sources describe their stored reanalysis model rather than assuming ERA5',()=>{
  const page=renderCityPage({...city,climate:[{month:10,mean_c:18,high_c:24,rain_mm:30,model:'MERRA-2',source_url:'https://power.larc.nasa.gov/docs/methodology/meteorology/',checked_at:'2026-10-27'}]},{},{date:'2026-10-27'}).body;
  assert.match(page,/NASA POWER/);
  assert.match(page,/MERRA-2/);
  assert.doesNotMatch(page,/图中是ERA5/);
});

test('sparse city search titles only promise supported data and a usable meeting converter',()=>{
  const sparse=renderCityPage(city,{},{date:'2026-10-27'});
  assert.equal(sparse.title,'测试城市旅居资料：会议时差与入境参考');
  const climate=renderCityPage({...city,climate:[{month:10,mean_c:0}]},{},{date:'2026-10-27'});
  assert.equal(climate.title,'测试城市旅居资料：历史气候与会议时差');
  const costs=renderCityPage({...city,costs:{...city.costs,observations:[{scope:'city',amount:1}]}},{},{date:'2026-10-27'});
  assert.equal(costs.title,'测试城市旅居资料：消费参考与会议时差');
  const invalid=renderCityPage({...city,location:{timezone:'invalid'}},{},{date:'2026-10-27'});
  assert.equal(invalid.title,'测试城市旅居资料与入境参考');
  assert.doesNotMatch(invalid.description,/支持与北京的会议时间换算/);
  const complete=renderCityPage({...city,climate:[{month:10,mean_c:0}],costs:{...city.costs,observations:[{scope:'city',amount:1}]}},{},{date:'2026-10-27'});
  assert.equal(complete.title,'测试城市数字游民指南：预算、月份与远程工作');
});

test('reviewed monthly guides add an accurate budget entrance without implying city price samples exist',()=>{
  const page=renderCityPage({...city,slug:'dali',name_zh:'大理',country_id:'CN',country_name:'中国'},{},{date:'2026-10-27'});
  assert.match(page.title,/月住费用/);
  assert.match(page.description,/单人30晚的月住费用指南/);
  assert.match(page.description,/城市消费样本待补充/);
  assert.doesNotMatch(page.description,/工作许可|停留条件/);
  assert.match(page.description,/入住证件与登记要求/);
  assert.match(page.body,/href="\/guides\/dali-monthly-budget\/"/);
});

test('requested month is rendered before JavaScript and official resource checks appear in the city flow',()=>{
  const thai=renderCityPage({...city,country_id:'TH'},{},{date:'2026-10-19',month:12}).body;
  assert.match(thai,/option value="12" selected/);
  assert.match(thai,/thaiembbeij.org\/th\/news\/updateofvisaexemption/);
  assert.match(renderCityPage({...city,slug:'lisbon'},{},{date:'2026-10-19'}).body,/Second Home Mercado/);
});

test('domestic city entry copy asks about check-in documents without implying foreign work permits',()=>{
  const page=renderCityPage({...city,country_id:'CN',entry:{label:'境内',evidence_level:'legacy',detail:'原记录标签，尚未逐项复核；停留条件与合法远程工作需分别确认。',source_url:'https://example.com/check-in',checked_at:'2026-10-18'}},{},{date:'2026-10-20'});
  const entry=page.body.match(/<section class="city-section" id="entry"[\s\S]*?<\/section>/)?.[0];
  assert.ok(entry);
  assert.match(entry,/证件|入住登记/);
  assert.match(entry,/中国大陆居民/);
  assert.doesNotMatch(entry,/远程工作许可|远程工作签证|能住多久/);
  assert.match(entry,/https:\/\/example.com\/check-in/);
  assert.match(entry,/2026-10-18/);
});

test('user budget uses explicit inputs and reports omitted expenses', () => {
  assert.deepEqual(planBudget({rent:'',food:'',other:'',days:30}), {amount:null,error:false,missing:['房租','餐费','其他开销']});
  assert.deepEqual(planBudget({rent:'3000',food:'100',other:'600',days:15}), {amount:3300,error:false,missing:[]});
  assert.deepEqual(planBudget({rent:'0',food:'100',other:'',days:10}), {amount:1000,error:false,missing:['其他开销']});
  assert.equal(planBudget({rent:'-1',days:30}).error,true);
  assert.equal(planBudget({rent:3000,days:366}).error,true);
});

test('meeting converter handles destination summer time and date rollover', () => {
  assert.deepEqual(meetingTime('2027-01-15',9,'Europe/Lisbon'),{date:'2027-01-15',time:'01:00'});
  assert.deepEqual(meetingTime('2027-07-15',9,'Europe/Lisbon'),{date:'2027-07-15',time:'02:00'});
  assert.deepEqual(meetingTime('2027-01-15',1,'America/New_York'),{date:'2027-01-14',time:'12:00'});
  assert.equal(meetingTime('2027-02-30',9,'Asia/Tokyo'),null);
  assert.equal(meetingTime('2027-01-15',9,'unknown-zone'),null);
});

test('missing climate remains unknown while observed zero rain stays zero', () => {
  assert.equal(monthValues(city,10).mean,null);
  assert.equal(monthValues(city,10).rain,0);
  assert.equal(monthValues(city,11).rain,null);
  const chart=climateChart(city.climate,10);
  assert.ok(!chart.includes('NaN'));
  assert.ok(!chart.includes('Infinity'));
  assert.match(chart,/chart-missing/);
});

test('every climate month exposes a named control, including missing values and zero rain', () => {
  const chart=climateChart([{month:1,mean_c:-2.4,rain_mm:0},{month:10,mean_c:12,rain_mm:78}],10);
  assert.match(chart,/均温 °C.*降雨 mm/);
  assert.doesNotMatch(chart,/<text class="chart-unit"|悬浮或点按月份/);
  const controls=[...chart.matchAll(/<button\b[^>]*data-climate-month="(\d+)"[^>]*>/g)];
  assert.equal(controls.length,12);
  assert.match(controls[0][0],/aria-label="1 月，历史均温 -2°C，月平均降雨 0 mm"/);
  assert.match(controls[1][0],/aria-label="2 月，历史均温 待补充，月平均降雨 待补充"/);
  assert.match(controls[9][0],/aria-pressed="true"/);
  assert.match(chart,/role="tooltip"[^>]*hidden/);
  assert.doesNotMatch(climateChart([],10),/data-climate-month/);
});

test('cost rates convert from display CNY without turning national data into city costs', () => {
  const model=cityCostModel(city.costs);
  assert.equal(model.rates.USD.rate,1/6.68);
  assert.equal(model.items.filter(row=>row.scope==='city').length,0);
  assert.equal(model.items[0].scope,'national');
  assert.ok(!('monthly' in model));
  assert.equal(formatAmount(null),'待补充');
  assert.equal(formatAmount(0,'CNY'),'¥0');
});

test('national housing and actual rent spending never become a city rent adoption action', () => {
  const observations = [
    {scope:'national',provider:'estat',category:'housing',field:'housing',label:'住房支出',amount:21667,currency:'JPY',period:'month',unit:'JPY/单身家庭/月',quality:'official_reference',quality_flags:['includes_owner_occupiers'],conversion:{amount:964.18,currency:'CNY'}},
    {scope:'national',provider:'estat',category:'housing',field:'actual_rent_spend',label:'实际房租支出',amount:17606,currency:'JPY',period:'month',unit:'JPY/单身家庭/月',quality:'official_reference',quality_flags:['includes_owner_occupiers'],conversion:{amount:783.47,currency:'CNY'}},
  ];
  const page=renderCityPage({...city,costs:{...city.costs,observations}},{},{date:'2026-10-18'});
  assert.match(page.body,/住房支出/);
  assert.match(page.body,/实际房租支出/);
  assert.ok(!page.body.includes('data-budget-fill='));
  assert.ok(!page.body.includes('JPY/单身家庭/月'));
  assert.match(page.body,/\/ 单身家庭 \/ 月/);
});

test('only an eligible city monthly asking rent can be adopted, while reviewed prices remain readable', () => {
  const rent={scope:'city',provider:'costcompass',category:'housing',field:'housing_1br_center',label:'1BR Apartment (city-wide)',amount:446.81,currency:'USD',period:'month',unit:'month',quality:'sample',quality_flags:['asking_rent'],conversion:{amount:2987.47,currency:'CNY'}};
  const observations=[
    rent,
    {...rent,field:'housing_1br_outside',amount:38.19,quality:'review',conversion:{amount:255.35,currency:'CNY'}},
    {...rent,field:'housing_3br_center',quality_flags:['asking_rent','rent_outlier_requires_review'],conversion:{amount:266,currency:'CNY'}},
    {...rent,provider:'estat',conversion:{amount:300,currency:'CNY'}},
    {...rent,period:'day',conversion:{amount:100,currency:'CNY'}},
    {...rent,field:'housing',conversion:{amount:400,currency:'CNY'}},
    {...rent,quality_flags:[],conversion:{amount:500,currency:'CNY'}},
    {...rent,conversion:null},
  ];
  const page=renderCityPage({...city,costs:{...city.costs,observations}},{},{date:'2026-10-18'});
  const fillAmounts=[...page.body.matchAll(/data-budget-fill="([^"]+)"/g)].map(match=>Number(match[1]));
  assert.deepEqual(fillAmounts,[2987.47]);
  assert.match(page.body,/样本待复核/);
  assert.match(page.body,/估算.*实际短租报价要重新问/);
  assert.match(page.body,/id="budget-rent"[^>]*data-budget-input/);
});

test('SSR city guide keeps sources, scopes, unknowns, calendar and draft SEO readable', () => {
  const page=renderCityPage(city,{SITE_ORIGIN:'https://nomads.example/'},{date:'2026-10-18'});
  assert.match(page.body,/这座城市的分项价格还没收录/);
  assert.match(page.body,/没有适合自动填入的报价，可自行填写/);
  assert.match(page.body,/日本全国单身家庭月均支出/);
  assert.match(page.body,/不能当作测试城市的租房总预算/);
  assert.match(page.body,/未填项未计入/);
  assert.match(page.body,/旧资料月成本/);
  assert.match(page.body,/data-month-temperature>待补充/);
  assert.match(page.body,/data-month-rain>0 mm/);
  assert.match(page.body,/data-meeting-time[^>]*>10:00/);
  const document=shell({...page,env:{PREVIEW:'false',SITE_ORIGIN:'https://nomads.example'}});
  assert.match(document,/noindex,follow/);
  assert.match(document,/<link rel="canonical" href="https:\/\/nomads.example\/cities\/test-place\/">/);
  assert.match(document,/"@type":"Place"/);
});

test('untrusted source text cannot break out of markup or embedded city data', () => {
  const page=renderCityPage({...city,name_zh:'</script><img src=x onerror=evil()>',months:[{month:10,suitability:'unknown',evidence_note:'</script><script>evil()</script>'}]},{},{date:'2026-10-18'});
  assert.ok(!page.body.includes('</script><script>evil()'));
  assert.match(page.body,/\\u003c\/script>/);
  assert.match(page.body,/&lt;img/);
});


test('consumer references and prefilled monthly overview precede the closed quote adjustment', () => {
  const rent={scope:'city',provider:'costcompass',category:'housing',field:'housing_1br_center',label:'1BR city-wide',amount:500,currency:'USD',period:'month',unit:'month',quality:'sample',quality_flags:['asking_rent'],conversion:{amount:3300,currency:'CNY'}};
  const observations=[rent,{...rent,category:'food',field:'food_rice_1kg',label:'Rice',period:'item',quality_flags:[]}];
  const html=renderCityPage({...city,costs:{...city.costs,observations}},{},{date:'2026-10-18'}).body;
  assert.ok(html.indexOf('data-traveler-overview') < html.indexOf('id="budget-rent"'));
  assert.ok(html.indexOf('data-budget-fill=') < html.indexOf('id="budget-rent"'));
  assert.match(html,/<details id="budget-adjustment"[^>]*><summary/);
  assert.ok(!/<details id="budget-adjustment"[^>]*\bopen/.test(html));
  assert.match(html,/按我的报价调整/);assert.match(html,/id="budget-rent"[^>]*value="3300"/);
  assert.match(html, /<details class="city-disclosure city-price-category"><summary>日常食品/);
  assert.ok(!html.includes('class="city-disclosure city-price-category" open'));
  assert.match(html,/已知开销小计/);assert.match(html,/待补/);
});

test('readable Beijing time differences account for DST, fractional offsets and date boundaries', () => {
  assert.equal(timeDifference('2026-10-18', 'Asia/Bangkok'), '比北京慢 1 小时');
  assert.equal(timeDifference('2026-01-18', 'Europe/Lisbon'), '比北京慢 8 小时');
  assert.equal(timeDifference('2026-07-18', 'Europe/Lisbon'), '比北京慢 7 小时');
  assert.equal(timeDifference('2026-10-18', 'Asia/Kathmandu'), '比北京慢 2 小时 15 分钟');
  assert.equal(timeDifference('2026-10-18', 'Pacific/Auckland'), '比北京快 5 小时');
  assert.equal(timeDifference('2026-10-18', 'Asia/Shanghai'), '与北京同一时间');
  assert.equal(timeDifference('2026-10-18', 'America/Los_Angeles', 1), '比北京慢 15 小时');
  assert.equal(timeDifference('2026-02-30', 'Asia/Tokyo'), '时差待补充');
  assert.equal(timeDifference('2026-10-18', 'invalid'), '时差待补充');
});

test('Seoul visitor transport stays unfilled in both SSR and reset data while historical samples remain readable',()=>{
  const observations=[{scope:'city',provider:'costcompass',category:'transport',field:'transport_monthly_pass',label:'Public transport monthly pass',amount:338.99,currency:'CNY',period:'month',quality:'sample',quality_flags:[],source_url:'https://example.com/month-pass'}, {scope:'city',provider:'costcompass',category:'transport',field:'transport_oneway_ticket',label:'Single ticket',amount:8,currency:'CNY',period:'trip',quality:'sample',quality_flags:[]}];
  const before=structuredClone(observations);
  const page=renderCityPage({...city,slug:'seoul',country_id:'KR',costs:{...city.costs,observations,sources:[{url:'https://example.com/month-pass',title:'Historical transit sample'}]}},{},{date:'2026-10-27'}).body;
  const data=JSON.parse(/id="city-guide-data">([\s\S]*?)<\/script>/.exec(page)[1]);
  assert.equal(data.budget.defaults.transport.amount,null);
  assert.equal(data.budget.defaults.transport.source,null);
  assert.match(page, /id="budget-transport"[^>]*value=""/);
  assert.match(page,/首尔短访交通按实际票种与路线填写/);
  assert.match(page,/seoul-climate-card-short-stay-2026/);
  assert.match(page,/https:\/\/example.com\/month-pass/);
  assert.deepEqual(observations,before);
  const other=renderCityPage({...city,costs:{...city.costs,observations}},{},{date:'2026-10-27'}).body;
  assert.equal(JSON.parse(/id="city-guide-data">([\s\S]*?)<\/script>/.exec(other)[1]).budget.defaults.transport.amount,338.99);
});

test('city invitation preserves geography, population scope, landmarks and culture before planning tools',()=>{
  const profile={schemaVersion:1,slug:city.slug,tagline:'湖畔，抬头是群峰',tags:['湖畔','山麓'],
    geography:[{label:'地理位置',value:'山麓的谷地'},{label:'地理坐标',value:'28.27°N / 83.97°E',note:'城市参考点；不代表行政边界'}],
    statistics:[{label:'人口',value:'约 51.35 万',note:'2021 年人口普查；大都市行政区，含城郊 33 个 ward；不等同于湖滨城区'},{label:'官方语言',value:'尼泊尔语',note:'国家或地区口径'}],
    landmarks:[{title:'湖泊 Phewa Lake',detail:'湖滨是城市的日常风景'}],culture:[{label:'当地吃食',value:'米饭配扁豆汤'}],
    sources:[{title:'城市官方资料',url:'https://example.com/city-profile',date:'2026-10-27'}]};
  const html=renderCityPage({...city,profile},{},{date:'2026-10-27',month:10}).body;
  for(const text of ['湖畔，抬头是群峰','山麓的谷地','28.27°N / 83.97°E','不代表行政边界','约 51.35 万','2021 年人口普查；大都市行政区，含城郊 33 个 ward；不等同于湖滨城区','湖泊 Phewa Lake','湖滨是城市的日常风景','米饭配扁豆汤','国家或地区口径','https://example.com/city-profile'])assert.ok(html.includes(text),text);
  assert.ok(html.indexOf('id="city-life"')<html.indexOf('id="budget"'));
  assert.match(shell({...renderCityPage({...city,profile},{},{date:'2026-10-27'}),env:{}}),/data-share-page/);
  for(const hook of ['data-save=','data-compare=','id="budget-rent"','id="city-month"','id="meeting-date"','id="places"','id="entry"'])assert.ok(html.includes(hook),hook);
  assert.match(html,/<details class="city-disclosure city-profile-sources">/);
});

test('top month climate reads the requested month without changing original climate interaction hooks',()=>{
  const html=renderCityPage({...city,climate:[{month:11,mean_c:17,rain_mm:8}]},{},{date:'2026-10-27',month:11}).body;
  assert.match(html,/data-invitation-month>11 月均温/);
  assert.match(html,/data-invitation-temperature>17°C/);
  assert.match(html,/气候统计：2023–2025/);
  assert.equal([...html.matchAll(/data-month-temperature/g)].length,1);
  assert.equal([...html.matchAll(/data-time-difference(?=[\s>])/g)].length,1);
  assert.match(html,/\/modules\/city-profile-invitation.js/);
});

test('missing city profile does not invent geography, landmarks or empty profile placeholders',()=>{
  const html=renderCityPage(city,{},{date:'2026-10-27'}).body;
  assert.doesNotMatch(html,/id="city-life"|city-landmark|城市风貌待补充|人口待补充/);
  assert.match(html,/城市的简短介绍。/);
  assert.match(html,/https:\/\/example.com\/photo/);
  const unsafe=renderCityPage({...city,profile:{tagline:'<img src=x onerror=evil()>',tags:[],geography:[],statistics:[],landmarks:[{title:'<script>evil()</script>',detail:'地点'}],culture:[],sources:[]}},{},{date:'2026-10-27'}).body;
  assert.doesNotMatch(unsafe,/<img src=x onerror=evil\(\)>|<script>evil\(\)<\/script>/);
  assert.match(unsafe,/&lt;script&gt;evil/);
});

test('advisory cities introduce city reference material without a residential invitation',()=>{
  const page=renderCityPage({...city,slug:'kabul',name_zh:'喀布尔',country_id:'AF',profile:{tagline:'山谷中的城市',geography:[{label:'地理位置',value:'山谷'}],statistics:[],landmarks:[],culture:[],sources:[]}},{},{date:'2026-10-27'}).body;
  assert.ok(page.indexOf('aria-label="出行提醒"')<page.indexOf('class="city-invitation-hero'));
  assert.match(page,/认识喀布尔的城市风貌/);
  assert.match(page,/先核对出行提醒/);
  assert.doesNotMatch(page,/在喀布尔，住进当地生活|准备住一阵|把日常安排好/);
  for(const hook of ['id="budget"','id="season"','id="work"','id="entry"'])assert.ok(page.includes(hook));
});


test('Singapore visitor transport does not default to a resident monthly pass',()=>{
 const observations=[{scope:'city',provider:'costcompass',category:'transportation',field:'transport_monthly_pass',label:'Monthly pass',amount:120,currency:'CNY',period:'month',quality:'sample',quality_flags:[]}];
 const page=renderCityPage({...city,slug:'singapore',country_id:'SG',costs:{...city.costs,observations}},{},{date:'2026-10-27'}).body;
 const data=JSON.parse(/id="city-guide-data">([\s\S]*?)<\/script>/.exec(page)[1]);
 assert.equal(data.budget.defaults.transport.amount,null);
 assert.match(page,/id="budget-transport"[^>]*value=""/);
 assert.match(page,/新加坡短访交通按实际票种与路线填写/);
 assert.match(page,/Monthly pass|公共交通月票/);
});

test('reference CNY sits beside USD and dated day passes only appear in the three researched cities',()=>{
  for (const [slug,operators] of Object.entries({
    'chiang-mai':['RealSpace','Yellow','Alt_ChiangMai'],
    'da-nang':['Space A','Enosta 一号店','Coworking Danang','Seaview'],
    penang:['Settlements'],
  })) {
    const {body} = renderCityPage({...city,slug},{},{date:'2026-12-29'});
    assert.ok(body.includes(monthlyReference(city.budget_amount,'CNY')));
    assert.match(body,/选城用 · 历史月参考/);
    assert.match(body,/按停留天数和已填单价另算，两笔金额不用相加/);
    assert.ok(body.includes(`850 · ${RANKING_FX.date} ECB`));
    assert.ok(body.includes(`?desk=${slug}#workday`));
    assert.doesNotMatch(body,/本栏暂时没有工位价格/);
    for (const name of operators) assert.ok(body.includes(name),name);
  }
  const blank = renderCityPage({...city,budget_amount:null},{},{date:'2026-12-29'});
  assert.doesNotMatch(blank.body,/≈¥0|RealSpace|city-day-passes|两笔金额不用相加/);
});

test('January day-pass meeting and rainfall are available in city markup before hydration',()=>{
  const info={...city,slug:'da-nang',name_zh:'岘港',location:{timezone:'Asia/Ho_Chi_Minh'}};
  const opts={date:'2026-12-29',month:1};
  const initial=renderCityPage(info,{},opts).body;
  assert.match(initial,/1 月雨天 56\/93 天/);
  assert.match(initial,/data-meeting-time[^>]*>19:00–19:30/);
  const url=new URL('https://roamorrow.com/nomads/cities/da-nang/?month=1&desk=da-nang&call=1170&callMinutes=90&budget=6000&budgetCurrency=CNY&recommendedOnly=1');
  const linked=renderCityPage(info,{},{...opts,url}).body;
  assert.match(linked,/value="19.5" selected>19:30/);
  assert.match(linked,/value="90" selected>90 分钟/);
  assert.match(linked,/data-meeting-time[^>]*>18:30–20:00/);
  assert.match(linked,/data-share-ceiling hidden><input type="checkbox" autocomplete="off">同时分享月预算上限/);
  assert.match(linked,/data-workday-link href="[^"]*recommendedOnly=1&amp;budget=6000&amp;budgetCurrency=CNY/);
  assert.match(linked,/id="meeting-date" value="2027-01-04"/);
  url.searchParams.set('callDate','2027-01-11');
  const shared=renderCityPage(info,{},{...opts,url}).body;
  assert.match(shared,/id="meeting-date" value="2027-01-11"/);
  assert.match(shared,/分享网址会带上会议日期和时段/);
});

test('city snippets reuse the dated monthly estimate and the compact months shown in the page', () => {
  const record = {...city, budget_checked_at:'2026-10-17', months:[1, 2, 11].map(month => ({month, suitability:'recommended'}))};
  const page = renderCityPage(record);
  const amount = monthlyReference(record.budget_amount, 'CNY');
  assert.ok(page.description.includes('历史月费估算' + amount + '（2026-10 核对美元预算，按 ' + RANKING_FX.date + ' 汇率折算）'));
  assert.ok(page.body.includes(amount));
  assert.match(page.description, /参考月份为 1–2、11 月/);
  assert.ok(page.body.includes('href="/destinations/"'));
  for (const change of [{budget_amount:null}, {budget_amount:0}, {budget_currency:'JPY'}, {budget_checked_at:null}]) {
    const sparse = renderCityPage({...record, ...change, months:[]});
    assert.doesNotMatch(sparse.description, /¥|参考月份|历史月费/);
  }
  const warning = renderCityPage({...record, country_id:'SY', slug:'damascus'});
  assert.match(warning.description, /暂勿前往/);
  assert.doesNotMatch(warning.description, /¥|参考月份/);
});
