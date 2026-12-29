import rainCities from '../data/rain-calendar.json' with {type:'json'};
import {summarize} from '../public/modules/rain-calendar.js';
import {monthlyReference, RANKING_FX} from '../public/modules/budget-currency.js';
import {climateComfort} from '../public/modules/places.js';
import { KEYS, SEASONAL_VIEW, parseState, rankCities, esc } from '../public/modules/ranking.js';

const origin = 'https://roamorrow.com/nomads';
export const DOMESTIC_START = '<!-- seasonal:domestic:start -->';
export const DOMESTIC_END = '<!-- seasonal:domestic:end -->';
export const NEEDS_START = '<!-- seasonal:needs:start -->';
export const NEEDS_END = '<!-- seasonal:needs:end -->';
export const DOMESTIC_COUNT = 5;
export const NEED_COUNT = 3;

const money = amount => monthlyReference(amount,'CNY');
const cityName = city => city.name.replace(/（[^）]*）/g, '');
const cityLink = (city,month=SEASONAL_VIEW.month) => `<a href="${origin}/cities/${city.slug}/?month=${month}">${esc(cityName(city))}</a>`;
const monthMean = (city, month) => city.months?.[month - 1]?.meanC;
const temperature = (city, month) => Number.isFinite(monthMean(city, month)) ? Math.round(monthMean(city, month)) + '°C' : '—';
const scored = city => Number.isFinite(city.score) && KEYS.every(key => Number.isFinite(city.scores?.[key]));
const ranked = (catalog, url) => rankCities(catalog, parseState(new URL(url)));
const monthQuery = () => `month=${SEASONAL_VIEW.month}&season=${SEASONAL_VIEW.id}`;

export function recommendationViews() {
  const current = monthQuery();
  return [
    {key:'budget', label:'月预算≤$1,000', query:`preset=budget&budget=1000&${current}`, metric:'budget'},
    {key:'visa', label:'大陆护照免签＋≤$1,000', query:`preset=visa&budget=1000&${current}`, metric:'budget'},
    {key:'internet', label:'国外 · 网络优先', query:`preset=internet&abroad=1&${current}`, metric:'internet'},
    {key:'safe', label:'国外 · 安全优先', query:`preset=safe&abroad=1&${current}`, metric:'safety'},
    {key:'warm', label:`${SEASONAL_VIEW.month}月温暖 · 18–28°C`, query:`warm=1&abroad=1&${current}`, metric:'temperature'},
    {key:'winter', label:'1月避寒', query:'preset=winter&abroad=1', metric:'temperature'},
  ].map(view => ({...view, url:`${origin}/?${view.query}`}));
}

function validateCatalog(catalog) {
  if (!Array.isArray(catalog) || !catalog.length) throw new Error('推荐目录为空。');
  if (new Set(catalog.map(city => city.slug)).size !== catalog.length || catalog.some(city => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(city.slug))) throw new Error('推荐目录存在重复或不合法城市。');
}

export function domesticRecommendations(catalog) {
  validateCatalog(catalog);
  const url = `${origin}/?country=CN&month=${SEASONAL_VIEW.month}`;
  const cities = ranked(catalog, url);
  const top = cities.filter(scored).slice(0, DOMESTIC_COUNT);
  if (!top.length || top.some(city => !Number.isFinite(city.budget) || city.budget <= 0)) throw new Error('国内推荐没有完整城市。');
  // These are directory links, never a second ranking with guessed scores.
  const other = cities.filter(city => city.score === null);
  const dali = other.findIndex(city => city.slug === 'dali');
  if (dali > 0) other.unshift(...other.splice(dali, 1));
  return {url, total:cities.length, scoredCount:cities.filter(scored).length, cities:top, other};
}

export function needRecommendations(catalog) {
  validateCatalog(catalog);
  return recommendationViews().map(view => {
    const state = parseState(new URL(view.url));
    const all = ranked(catalog, view.url);
    // Do not skip a top result with missing evidence and silently call the next one #1.
    const cities = all.slice(0, NEED_COUNT);
    if (cities.length !== NEED_COUNT || cities.some(city => !scored(city) || !Number.isFinite(city.budget) || city.budget <= 0 || view.metric === 'temperature' && !Number.isFinite(monthMean(city, state.month)))) throw new Error(`需求推荐 ${view.key} 缺少前三名的必要数据。`);
    return {...view, state, total:all.length, cities};
  });
}

export function recommendedMonths(city) {
  const values = city.months.filter(item => item.status === 'recommended').map(item => item.month);
  const ranges = [];
  for (const value of values) {
    const last = ranges.at(-1);
    if (last && value === last[1] + 1) last[1] = value;
    else ranges.push([value, value]);
  }
  return ranges.length ? ranges.map(([start,end]) => start === end ? start : `${start}–${end}`).join('、') + '月' : '—';
}

export function renderDomesticBlock(catalog) {
  const group = domesticRecommendations(catalog);
  const month = SEASONAL_VIEW.month;
  const lines = [DOMESTIC_START, '## 国内先看哪里', '', `以下是 ${SEASONAL_VIEW.month} 月的国内推荐。收录 ${group.total} 座城市，其中 ${group.scoredCount} 座有足够数据参与排名。`, '',
    `<table tabindex="0" aria-label="国内综合推荐">`,
    `<thead><tr><th scope="col" width="220">城市月参考</th><th scope="col" width="530">${month}月舒适度 · 推荐月份</th></tr></thead>`, '<tbody>'];
  for (const [i, city] of group.cities.entries()) lines.push(`<tr><td>${i+1}. ${cityLink(city)}　 ${monthlyReference(city.budget,"CNY")}</td><td>${climateComfort(city.months[month-1])?.toFixed(1)??'—'} / 10<br>${recommendedMonths(city)}</td></tr>`);
  lines.push('</tbody>', '</table>', '', `[查看全部国内目的地 →](${group.url})`);
  if (group.other.length) {
    lines.push('', `另外 ${group.other.length} 座城市先看 ${month} 月均温，月预算和评分还在补充。`, '');
    const local = group.other.map(city => cityLink(city) + (Number.isFinite(monthMean(city,month)) ? '&nbsp;'+temperature(city,month) : ''));
    for (let i=0; i<local.length; i+=3) {
      lines.push(local.slice(i,i+3).join(' · ') + (i+3<local.length ? '<br>' : ''));
    }
  }
  lines.push(DOMESTIC_END);
  return lines.join('\n');
}

function needDetail(city, view) {
  if (view.metric === 'budget' || view.metric === 'temperature') return temperature(city, view.state.month) + ' ' + money(city.budget);
  return city.scores[view.metric] + '分 ' + money(city.budget);
}

export function renderNeedsBlock(catalog) {
  const views = needRecommendations(catalog);
  const lines = [NEEDS_START, '## 按你在意的选', '', `除 1 月避寒外，各组均按 ${SEASONAL_VIEW.month} 月排序。花费是人民币月参考，网络与安全为历史评分，满分 10 分。`, '',
    '<table tabindex="0" aria-label="按预算、签证、网络、安全与季节选城市，按当前条件排序">',
    '<thead><tr><th scope="col">筛选条件</th><th scope="col" width="595">城市与月花费</th></tr></thead>', '<tbody>'];
  for (const view of views) {
    const label=view.label.replace('月预算≤','月预算＋≤').replace('大陆护照免签','大陆护照＋免签').split(/＋| · /).map(esc).join('<br>');
    lines.push(`<tr><th scope="row" width="166">${label}<br><a href="${esc(view.url)}">${view.total} 城 ↗</a></th><td>${view.cities.map(city => `${cityLink(city,view.state.month)} ${esc(needDetail(city, view))}`).join('<br>')}</td></tr>`);
  }
  lines.push('</tbody>', '</table>', NEEDS_END);
  return lines.join('\n');
}

// This worked example keeps January even when the monthly ranking rolls forward.
export const JANUARY_START = '<!-- january:example:start -->';
export const JANUARY_END = '<!-- january:example:end -->';

export function januaryExample(catalog) {
  const url = origin+'/?budget=6000&budgetCurrency=CNY&month=1';
  const domestic = url+'&country=CN';
  const rain = slug => {
    const {total,size} = summarize(rainCities[slug],1);
    return `雨天 ${total}/${size}`;
  };
  const candidates = ranked(catalog, url);
  const recommended = url+'&recommendedOnly=1';
  const penang = catalog.find(c=>c.slug==='penang');
  if (!Number.isFinite(penang?.budget) || penang.budget*RANKING_FX.cnyPerUSD <= 6000) {
    throw Error('槟城超预算的示例需要复核。');
  }
  const amount = slug => {
    const city = candidates.find(c=>c.slug===slug);
    if (!city) throw Error('一月 6,000 元示例需要重新选城或核对预算：'+slug);
    return monthlyReference(city.budget,'CNY');
  };
  return [
    JANUARY_START,
    '以下按工作日、已办入场计算。票价沿用门店当地货币。',
    '',
    `**[清迈](${origin}/cities/chiang-mai/?month=1&budget=6000&budgetCurrency=CNY&desk=chiang-mai&call=1200#work)　${amount('chiang-mai')}　${rain('chiang-mai')}**`,
    '',
    '[RealSpace](https://realspacecm.com/day-pass)　300 泰铢，开到午夜。散会后还能坐 4 小时 30 分钟。换成北京早上九点开会，当地才八点，还没开门。',
    '',
    `**[岘港](${origin}/cities/da-nang/?month=1&budget=6000&budgetCurrency=CNY&desk=da-nang&call=1200#work)　${amount('da-nang')}　${rain('da-nang')}**`,
    '',
    '- [Enosta 一号店](https://enostaspace.com/co-working)　110,000 越南盾。18:30 关门，赶不上。',
    '- [Space A](https://spacea-danang.com/pricing/)　250,000 越南盾。20:00 关门，散会后还剩 30 分钟。',
    '',
    `[换成北京 19:30 开 90 分钟](${origin}/cities/da-nang/?month=1&budget=6000&budgetCurrency=CNY&desk=da-nang&call=1170&callMinutes=90&roomLang=zh#work)，当地 18:30–20:00。Space A 刚好关门，留不出一分钟给临时加会。`,
    '',
    `**[槟城](${origin}/cities/penang/?month=1&budget=6000&budgetCurrency=CNY&desk=penang&call=1200#work)　${monthlyReference(penang.budget,'CNY')}　${rain('penang')}**`,
    '',
    '[Settlements](https://settlements.work/coworking/)　30 林吉特。当地与北京同一时间，日票只到 17:00。历史月花费也超过了预算。',
    '',
    `预算 6,000 元以内，一月可以选 [${candidates.length} 城](${url})，其中原资料推荐一月去的有 [${ranked(catalog,recommended).length} 城](${recommended})。国内可以先看[${ranked(catalog,domestic).map(c=>esc(cityName(c))).join('、')}](${domestic})。`,
    '',
    `每城只有一个历史月花费参考值，原资料未列样本量，房型和包含项也不统一。人民币按 [${RANKING_FX.date} 欧洲央行汇率](${RANKING_FX.source})换算，日票另列。雨天取三个一月的合计。`,
    '',
    '[2026-12-29 核对门店日票](research/2026-12-29-workday.md)，未到店实测。能待到散会也未必有电话亭，预订前另问。',
    JANUARY_END,
  ].join('\n');
}
