import {withPlanMonth} from './trip-state.js';
import {renderSeasonSummary} from './ranking-seasons.js';
import {mountMarkup} from './site-path.js';
import { cityMatchesQuery } from "./country-search.js";
import {recommendationEligible,entryUnavailable} from './recommendation-policy.js';
import {climateComfort,communityScore,comparableMetric} from './places.js';
import {referenceBudgetIn,monthlyReference} from './budget-currency.js';
// A dated editorial view; the underlying historical scores remain unchanged.
export const SEASONAL_VIEW = {
  id: '2026-12', month: 12, label: '12月出发建议', reviewedAt: '2026-12-12',
  guideSlug: 'december-chiang-mai-penang-xiamen',
  excludedCountries: ['JP'],
  note: '仅看原资料推荐本月出发的城市，另按赴日提醒筛选。入境条件以大陆普通护照为例，出发前请复核。',
  methodology: 'https://github.com/cubxxw/RemoteAI-Nomads/blob/main/guides/seasonal-2026-12.md',
};
export const KEYS = [
  "safety",
  "cost",
  "climate",
  "life",
  "internet",
  "community",
];
const monthFormatter = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Singapore',month:'numeric'});
export const currentMonth = (date = new Date()) => Number(monthFormatter.format(date));
export const displayMonth = (state, date = new Date()) => state.month || currentMonth(date);
export const monthContext = state => `按${displayMonth(state)}月历史气候排序 · ${state.month ? '已指定出发月份' : '跟随本月（新加坡时间）'}`;
export const LABELS = {
  safety: "安全",
  cost: "花费",
  climate: "气候舒适度",
  life: "生活条件",
  internet: "网络",
  community: "游民氛围",
};
export const DEFAULT_WEIGHTS = {
  safety: 30,
  cost: 25,
  climate: 15,
  community: 15,
  internet: 10,
  life: 5,
};
export const PRESETS = {
  default: { label: "综合推荐", weights: DEFAULT_WEIGHTS },
  budget: {
    label: "省钱优先",
    weights: {
      safety: 20,
      cost: 60,
      climate: 5,
      life: 5,
      internet: 5,
      community: 5,
    },
  },
  internet: {label:'网速优先',weights:{safety:20,cost:10,climate:5,life:3,internet:60,community:2}},
  winter: {
    label: "冬天避寒",
    weights: {
      safety: 20,
      cost: 20,
      climate: 40,
      life: 10,
      internet: 10,
      community: 5,
    },
    month: 1,
    warm: true,
  },
  safe: {
    label: "安全第一",
    weights: {
      safety: 60,
      cost: 10,
      climate: 10,
      life: 5,
      internet: 10,
      community: 5,
    },
  },
  visa: { label: "大陆护照免签", weights: DEFAULT_WEIGHTS, visa: "visa_free" },
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function validWeights(input) {
  const w = {};
  for (const key of KEYS) {
    const n = Number(input?.[key]);
    w[key] = Number.isFinite(n)
      ? Math.round(clamp(n, 0, 100) * 4) / 4
      : DEFAULT_WEIGHTS[key];
  }
  return KEYS.some((k) => w[k] > 0) ? w : { ...DEFAULT_WEIGHTS };
}
export const isDefault = (w) => KEYS.every((k) => w[k] === DEFAULT_WEIGHTS[k]);
// Upgrade the three formerly published presets in saved views and old links.
// Other user-defined weights remain explicit choices; advisories still apply.
const legacyPresetKeys={'5,80,5,5,4,1':'budget','5,5,4,5,80,1':'internet','80,5,5,5,4,1':'safe','25,50,8,10,5,2':'budget','25,10,5,8,50,2':'internet','50,10,12,15,10,3':'safe','31.25,25,18.75,18.75,6.25,5':'default'};
export function parseState(url) {
  const p = url.searchParams;
  const preset = Object.hasOwn(PRESETS, p.get('preset')) ? PRESETS[p.get('preset')] : PRESETS.default;
  const parts = p.get("w")?.split(",");
  const raw =
    parts?.length === 6
      ? Object.fromEntries(KEYS.map((k, i) => [k, parts[i]]))
      : preset.weights;
  const weights=validWeights(raw), presetKey=legacyPresetKeys[KEYS.map(key=>weights[key]).join(',')];
  const m = Number(p.has('month') ? p.get('month') : preset.month),
    b = Number(p.get("budget")),
    lim = Number(p.get("limit"));
  return {
    weights: {...(PRESETS[presetKey]?.weights || weights)},
    q: (p.get("q") || "").normalize("NFKC").trim().slice(0, 100),
    region: ["亚洲", "欧洲", "非洲", "美洲", "大洋洲"].includes(p.get("region"))
      ? p.get("region")
      : "",
    country: /^[A-Z]{2}$/.test((p.get('country') || '').toUpperCase()) ? p.get('country').toUpperCase() : '',
    abroad: p.get('abroad') === '1',
    budget: Number.isFinite(b) && b >= 0.01 && b <= 10000000 ? Math.round(b*100)/100 : null,
    // Older links with a numeric ceiling and no currency were in USD.
    budgetCurrency:p.get('budgetCurrency')==='CNY'||(!p.has('budgetCurrency')&&!p.has('budget'))?'CNY':'USD',
    month: Number.isInteger(m) && m > 0 && m < 13 ? m : null,
    recommendedOnly:p.get('recommendedOnly')==='1'&&(p.get('month')==='current'||Number.isInteger(m)&&m>=1&&m<=12),
    visa: !p.has('visa') ? preset.visa || '' : [
      "visa_free",
      "evisa",
      "arrival",
      "visa_required",
      "domestic",
      "permit",
    ].includes(p.get("visa"))
      ? p.get("visa")
      : "",
    season: p.get("season") === SEASONAL_VIEW.id && m === SEASONAL_VIEW.month ? SEASONAL_VIEW.id : "",
    warm: p.has('warm') ? p.get('warm') === '1' : !!preset.warm,
    incomplete: p.get("incomplete") === "1",
    limit: [40, 80, 120, 160, 200, 240, 280, 320, 360].includes(lim) ? lim : 40,
  };
}
export function stateParams(s) {
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  if (s.region) p.set("region", s.region);
  if (s.country) p.set('country', s.country);
  if (s.abroad) p.set('abroad', '1');
  if (s.month) p.set("month", String(s.month));
  else if (s.recommendedOnly) p.set('month', 'current');
  if (s.season === SEASONAL_VIEW.id && s.month === SEASONAL_VIEW.month) p.set("season", s.season);
  if (s.budget) p.set("budget", String(s.budget));
  if(s.budgetCurrency==='CNY' && s.budget)p.set('budgetCurrency','CNY');
  if(s.budgetCurrency==='USD' && !s.budget)p.set('budgetCurrency','USD');
  if(s.recommendedOnly)p.set('recommendedOnly','1');
  if (s.visa) p.set("visa", s.visa);
  if (s.warm) p.set("warm", "1");
  if (s.incomplete) p.set("incomplete", "1");
  if (!isDefault(s.weights))
    p.set("w", KEYS.map((k) => s.weights[k]).join(","));
  if (s.limit > 40) p.set("limit", String(s.limit));
  return p;
}
// A continuous editorial normalization of the same dated monthly USD reference.
// $300 => 10, $600 => 7.5, $1,200 => 5, $2,400 => 2.5; not a market quote or floor.
export function referenceCostScore(amount) {
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0
    ? clamp(10 - 2.5 * Math.log2(amount / 300), 0, 10) : null;
}
export function scoringValues(city,month=currentMonth()) {
  return {...city.scores,cost:referenceCostScore(city.budget),climate:climateComfort(city.months?.[month-1]),community:communityScore(city.communityPlaces) ?? city.scores?.community ?? null};
}
function scoreValue(city, weights, month=currentMonth()) {
  const values=scoringValues(city,month);
  // Unknown weather/life conditions are omitted, never replaced by old
  // environment scores or zero. The row explicitly names these gaps.
  const active = KEYS.filter((k) => weights[k] > 0 && !(['life','climate'].includes(k)&&!Number.isFinite(values[k])));
  if (!active.length) return null;
  if (
    active.some(
      (k) =>
        values[k] === null ||
        values[k] === undefined ||
        !Number.isFinite(values[k]),
    )
  )
    return null;
  const sum = active.reduce((n, k) => n + weights[k], 0);
  return active.reduce((n, k) => n + weights[k] * values[k], 0) / sum;
}
export function customScore(city, weights,month=currentMonth()) {
  const value = scoreValue(city, weights,month);
  return value === null ? null : Math.round(value * 10) / 10;
}
export function scoreLabel(city,state) {
  if(city.score===null)return '未评分';
  const values=scoringValues(city,displayMonth(state));
  const missing=['climate','life'].filter(key=>state.weights[key]>0&&!Number.isFinite(values[key]));
  return missing.length?missing.map(key=>key==='climate'?'气候':'生活').join('、')+'待补':isDefault(state.weights)?'综合分':'自定义分';
}
export function rankCities(cities, state, date = new Date()) {
  const query = state.q.normalize("NFKC").trim().toLocaleLowerCase();
  const month = displayMonth(state, date);
  const result = [], preciseScores = new Map();
  for (const city of cities) {
    if (!recommendationEligible(city)) continue;
    if (
      query &&
      !cityMatchesQuery(city, query)
    )
      continue;
    if (state.region && city.region !== state.region) continue;
    if (state.country && city.countryCode !== state.country) continue;
    if (state.abroad && (!city.countryCode || ['CN','HK','MO','TW'].includes(city.countryCode))) continue;
    if (state.season === SEASONAL_VIEW.id && state.month === SEASONAL_VIEW.month && SEASONAL_VIEW.excludedCountries.includes(city.countryCode)) continue;
    if (state.budget && (city.budget === null || referenceBudgetIn(city.budget,state.budgetCurrency) > state.budget))
      continue;
    if (state.visa && city.visa.code !== state.visa) continue;
    if ((state.recommendedOnly||state.season===SEASONAL_VIEW.id) && city.months[month - 1]?.status !== "recommended")
      continue;
    if (state.warm) {
      const t = city.months[month - 1]?.meanC;
      if (t === null || t === undefined || t < 18 || t > 28) continue;
    }
    const scoringMonth=state.scoringMonth||month;
    const precise = scoreValue(city, state.weights,scoringMonth);
    const score = precise === null ? null : Math.round(precise * 10) / 10;
    // A domestic view/search is also a discovery surface, not only a score table.
    // Other active filters still require their evidence; no budget or month is guessed.
    if (score === null && !state.incomplete && state.country !== 'CN' && !(query && city.countryCode === 'CN')) continue;
    preciseScores.set(city.slug, precise);
    result.push({ ...city, score, scoreMonth:scoringMonth });
  }
  result.sort(
    (a, b) =>
      (preciseScores.get(b.slug) ?? -1) - (preciseScores.get(a.slug) ?? -1) ||
      (state.weights.cost > Math.max(...KEYS.filter(key => key !== 'cost').map(key => state.weights[key])) ? (a.budget ?? Infinity) - (b.budget ?? Infinity) : 0) ||
      a.slug.localeCompare(b.slug, "en"),
  );
  return result.map((c, i) => ({
    ...c,
    rank: c.score === null ? null : i + 1,
  }));
}
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const flag = (code) =>
  /^[A-Z]{2}$/.test(code || "")
    ? String.fromCodePoint(...[...code].map((x) => 127397 + x.charCodeAt(0)))
    : "";
export const money = (v) =>
  v === null ? "—" : "$" + Math.round(v).toLocaleString("en-US");
// Search still provides direct access to the record, without a rank or score.
export function directoryMatches(cities,state) {
  const query=state.q?.normalize('NFKC').trim().toLocaleLowerCase();
  if (!query && !state.country) return '';
  const matches=cities.filter(city=>entryUnavailable(city)
    && (!query || cityMatchesQuery(city,query))
    && (!state.country || city.countryCode===state.country)
    && (!state.region || city.region===state.region)
    && !(state.abroad && ['CN','HK','MO','TW'].includes(city.countryCode)));
  if (!matches.length) return '';
  const links=matches.map(city=>`<a href="${esc(withPlanMonth('/cities/'+encodeURIComponent(city.slug)+'/',state.month))}">${esc(city.name)}</a>`);
  return mountMarkup(`<p>以下城市的入境资料标为“目前不可达”，可查阅档案，暂不参与排名。</p>${links.join(' · ')}`);
}
export function rowReason(city,month) {
  const tip=city.editionTip;
  if (month===1 && SEASONAL_VIEW.month!==1) {
    const work = {
      'da-nang':'北京 20:00 开 30 分钟，Space A 散会后还剩 30 分钟',
      'chiang-mai':'北京早九点开会，RealSpace 还没开门',
      penang:'Settlements 日票到下午五点，晚上开会得换地方',
    }[city.slug];
    if (work) {
      const href=withPlanMonth('/cities/'+encodeURIComponent(city.slug)+'/',month)+'#work';
      return mountMarkup(`<a class="rank-day-note" href="${esc(href)}">${esc(work)} ›</a>`);
    }
  }
  if (!tip || tip.id!==SEASONAL_VIEW.id || month!==SEASONAL_VIEW.month) return esc(city.why);
  const url=withPlanMonth('/cities/'+encodeURIComponent(city.slug)+'/',month)+'#seasonal-note-title-'+tip.id;
  return mountMarkup(`<a class="rank-field-note" href="${esc(url)}"><span>${esc(tip.id)}</span> ${esc(tip.text)} ›</a>`);
}
export function costCaption(amount,currency) {
  return currency==='CNY' ? 'CNY / 月' : Number.isFinite(amount) ? 'USD · '+monthlyReference(amount,'CNY') : 'USD / 月';
}
export function renderRow(c, state) {
  const image = c.photo ? `<img src="${esc(c.photo)}" alt="" width="960" height="641" loading="lazy" fetchpriority="${c.rank && c.rank<=3?'auto':'low'}" decoding="async" data-photo-label="${esc(c.name)}">` : "";
  const month = displayMonth(state);
  const mean = c.months[month - 1]?.meanC;
  const comfort=climateComfort(c.months[month-1]);
  const n = (v) => (v === null || v === undefined ? "—" : Number(v).toFixed(1));
  const bar = (v) =>
    `<svg class="micro-bar" viewBox="0 0 40 3" aria-hidden="true"><rect width="40" height="3" class="bar-track"/><rect width="${v === null || v === undefined ? 0 : Math.min(40, v * 4)}" height="3" class="bar-value"/></svg>`;
  return mountMarkup(`<article class="ranking-row" data-city="${esc(c.slug)}" data-score="${c.score ?? ""}" aria-label="${c.rank ? "第" + c.rank + "名，" : ""}${esc(c.name)}" tabindex="-1">
 <span class="rank-number" role="img" aria-label="${c.rank ? "第" + c.rank + "名" : "资料待补"}"><span class="rank-digit" aria-hidden="true">${c.rank ?? "—"}</span></span>
 <a class="rank-photo" href="${esc(withPlanMonth('/cities/'+encodeURIComponent(c.slug)+'/',state.month))}" tabindex="-1" aria-hidden="true">${c.photo ? `<template data-rank-image>${image}</template><noscript>${image}</noscript>` : `<span>${esc(c.name.slice(0, 1))}</span>`}</a>
 <div class="rank-identity"><a class="rank-city-link" href="${esc(withPlanMonth('/cities/'+encodeURIComponent(c.slug)+'/',state.month))}"><strong>${esc(c.name)}</strong></a><span class="rank-english"><span class="rank-city-name-en">${esc(c.nameEn)}</span><span class="rank-country-separator" aria-hidden="true">·</span><a class="rank-country-link" href="${esc(withPlanMonth('/countries/'+c.countryCode.toLowerCase()+'/',state.month))}" aria-label="查看${esc(c.country)}的城市"><span class="country-flag" role="img" aria-label="${esc(c.country)}旗帜">${["TW", "XK"].includes(c.countryCode) ? `<img src="/flags/${c.countryCode.toLowerCase()}.svg" alt="" width="16" height="12">` : flag(c.countryCode)}</span><span>${esc(c.country)}</span></a></span><p class="rank-reason">${rowReason(c,month)}</p><span class="mobile-visa" title="${esc(c.visa.detail)}">${esc(c.visa.label)} · 旧资料</span></div>
 <div class="rank-metric cost-cell"><span class="metric-mobile-label">月花费</span><strong title="历史估算；${esc(c.budgetBasis)}">${monthlyReference(c.budget,state.budgetCurrency)}</strong><small>${costCaption(c.budget,state.budgetCurrency)}</small></div>
 <div class="rank-metric safety-cell"><span class="metric-mobile-label">安全</span><strong>${n(c.scores.safety)}</strong>${bar(c.scores.safety)}</div>
 <div class="rank-metric climate-cell"><span class="metric-mobile-label">${month}月舒适度</span><strong title="${month}月舒适度 /10；按历史气温、高温与雨量估算；均温${Number.isFinite(mean)?Math.round(mean)+'°C':'待补'}">${n(comfort)}</strong><small>${month}月舒适度</small></div>
 <div class="rank-metric internet-cell"><span class="metric-mobile-label">网络</span><strong title="旧资料网络评分；不是房间实测 Mbps">${n(c.scores.internet)}</strong>${bar(c.scores.internet)}</div>
 ${renderSeasonSummary(c, month)}
 <div class="rank-visa"><span class="metric-mobile-label">大陆护照</span><span class="rank-visa-label" title="${esc(c.visa.detail)}">${esc(c.visa.label)}<span class="legacy-indicator" aria-label="原资料待复核">*</span></span></div>
 <div class="rank-score"><strong>${c.score === null ? "—" : c.score.toFixed(1)}</strong><small>${scoreLabel(c,state)}</small></div>
 <button type="button" class="rank-row-share" data-share-city="${esc(c.slug)}" aria-label="分享${esc(c.name)}"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M10 13V3m-4 4 4-4 4 4M4 11v6h12v-6"/></svg></button>
 <button class="rank-compare" data-compare="${esc(c.slug)}" data-name="${esc(c.name)}" aria-label="对比${esc(c.name)}" aria-pressed="false"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg></button>
 </article>`);
}
export function unratedHeading(cities) {
  const count=cities.filter(c=>c.score===null).length;
  if(!count)return '';
  const domestic=cities.filter(c=>c.score===null).every(c=>c.countryCode==='CN');
  return `<div class="rank-unrated-heading" role="heading" aria-level="2"><strong>${domestic?'继续了解国内目的地':'更多已收录目的地'}<span>${count} 座</span></strong><p>按已有资料继续了解，暂不参与评分</p></div>`;
}
export function renderRankingList(cities,state) {
  let inserted=false;
  return cities.map(c=>{
    const heading=c.score===null&&!inserted?unratedHeading(cities):'';
    if(c.score===null)inserted=true;
    return heading+renderRow(c,state);
  }).join('');
}
export function advantages(a, b,month=currentMonth()) {
  a={...a,scores:scoringValues(a,month)};b={...b,scores:scoringValues(b,month)};
  return KEYS.filter(
    (k) =>
      comparableMetric(k,a,b) && a.scores[k] !== null && b.scores[k] !== null && a.scores[k] > b.scores[k],
  )
    .sort((x, y) => a.scores[y] - b.scores[y] - (a.scores[x] - b.scores[x]))
    .slice(0, 2)
    .map((k) => LABELS[k]);
}
export function comparisonFitText(city,other,month=currentMonth()) {
  if(entryUnavailable(city))return '原入境资料标为目前不可达，保留资料供查询。';
  if(!recommendationEligible(city))return '已有官方暂勿前往提醒，暂不作为出发推荐。';
  const strengths=advantages(city,other,month);
  if(strengths.length)return `更适合看重${strengths.join('和')}的人。`;
  const months=city.months.filter(m=>m.status==='recommended'&&other.months[m.month-1]?.status!=='recommended').map(m=>m.month);
  return months.length?`可优先看看 ${months.join('、')} 月的出发条件。`:'先比较你的预算和出发月份，再做选择。';
}

// A compact transport for twelve months; the public API keeps descriptive field names.
export function packRankingData(cities) {
  return cities.map((c) => ({
    ...c,
    // Keep the counts used in scoring. Collection endpoints and grid metadata
    // remain available in the full public catalog and the city detail page.
    ...(c.communityPlaces && {communityPlaces:{
      coworking:c.communityPlaces.coworking,
      cafes:c.communityPlaces.cafes,
      checkedAt:c.communityPlaces.checkedAt,
    }}),
    months: c.months.map((m) => [
      m.status === "recommended" ? 1 : m.status === "caution" ? -1 : 0,
      m.meanC,
      m.highC,
      m.rainMm,
    ]),
  }));
}
export function unpackRankingData(cities) {
  return cities.map((c) => ({
    ...c,
    months: c.months.map((m, i) =>
      Array.isArray(m)
        ? {
            month: i + 1,
            status:
              m[0] === 1 ? "recommended" : m[0] === -1 ? "caution" : "unknown",
            meanC: m[1],
            highC: m[2],
            rainMm: m[3],
          }
        : m,
    ),
  }));
}
