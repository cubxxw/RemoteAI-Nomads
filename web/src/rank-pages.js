import {springFestival} from './spring-festival.js';
import {filmTeaser} from './monthly-film.js';
import {workday} from './workday.js';
import {rainFeature, withRainCounts} from './rain-feature.js';
import {rainPath} from '../public/modules/rain-calendar.js';
import {monthlyPicks} from './monthly-picks.js';
import {currentEdition,withEditionTips} from './seasonal-notes.js';
import {RANKING_FX} from '../public/modules/budget-currency.js';
import {rankingFilterMarkup} from './ranking-filter-markup.js';
import {enrichCommunity} from './community.js';
import {
  packRankingData,
  displayMonth,
  directoryMatches,
  monthContext,
  KEYS,
  LABELS,
  PRESETS,
  SEASONAL_VIEW,
  isDefault,
  parseState,
  rankCities,
  renderRow,
  renderRankingList,
  esc,
  stateParams,
} from "../public/modules/ranking.js";

import {RECOMMENDATION_POLICY_URL} from '../public/modules/recommendation-policy.js';
import { sceneFigure } from './editorial-scenes.js';
import { comparisonBody } from "./comparison-page.js";
import { comparisonMetadata } from './comparison-metadata.js';
import { comparisonArticle,renderComparisonArticle } from './comparison-article.js';
import { UI_PRESETS, VISA_LABELS, additionalFilters, viewLabel, quickFilters } from "../public/modules/rank-controls.js";

const rows = async (db, sql, args = []) =>
  (
    await db
      .prepare(sql)
      .bind(...args)
      .all()
  ).results;
const rankingCache = new Map();
// Public catalog only. Never cache private preview data or model/user state.
// Tools in one run repeatedly use the same 348-city catalog; coalesce those
// reads, and return independent copies so one request cannot alter another.
export async function loadRankings(env) {
  if(env.PREVIEW!=='false'||!env.RELEASE_ID||!env.SITE_ORIGIN)return readRankings(env);
  const key=env.SITE_ORIGIN+'|'+env.RELEASE_ID;let entry=rankingCache.get(key);
  if(!entry||entry.expires<=Date.now()){
    const promise=readRankings(env);entry={promise,expires:Date.now()+300000};rankingCache.set(key,entry);
    if(rankingCache.size>8)rankingCache.delete(rankingCache.keys().next().value);
    promise.catch(()=>{if(rankingCache.get(key)?.promise===promise)rankingCache.delete(key);});
  }
  return structuredClone(await entry.promise);
}
async function readRankings(env) {
  const where =
    env.PREVIEW === "false" ? "WHERE c.publication_status='published'" : "";
  const [base, months, climate] = await Promise.all([
    rows(
      env.DB,
      `SELECT c.id,c.slug,c.name_zh,c.name_en,c.country_id,c.region,c.budget_amount,c.budget_basis,c.budget_currency,c.budget_checked_at,c.checked_at,c.photo_url,c.photo_credit,c.photo_source,c.summary,k.name_zh country_name,k.iso2,s.safety,s.cost,s.climate,s.life,s.internet,s.community,s.original_metric_score,s.why_short,e.entry_type,e.label entry_label,e.detail entry_detail,l.latitude,l.longitude,l.timezone FROM cities c JOIN countries k ON k.id=c.country_id LEFT JOIN city_scores s ON s.city_id=c.id LEFT JOIN city_entry_conditions e ON e.city_id=c.id AND e.passport='CN' LEFT JOIN city_locations l ON l.city_id=c.id ${where}`,
    ),
    rows(
      env.DB,
      `SELECT m.city_id,m.month,m.suitability FROM city_months m JOIN cities c ON c.id=m.city_id ${where}`,
    ),
    rows(
      env.DB,
      `SELECT m.city_id,m.month,m.mean_c,m.high_c,m.rain_mm,m.model FROM city_climate_months m JOIN cities c ON c.id=m.city_id ${where}`,
    ),
  ]);
  const monthly = new Map(),
    weather = new Map(), climateModels = new Map();
  for (const m of months) {
    if (!monthly.has(m.city_id)) monthly.set(m.city_id, []);
    monthly.get(m.city_id).push(m);
  }
  for (const m of climate) {
    weather.set(m.city_id + ":" + m.month, m);
    if(m.model){if(!climateModels.has(m.city_id))climateModels.set(m.city_id,new Set());climateModels.get(m.city_id).add(m.model);}
  }
  return base.map((c) => enrichCommunity({
    slug: c.slug,
    name: c.name_zh,
    nameEn: c.name_en,
    country: c.country_name,
    countryCode: c.iso2,
    countryId: c.country_id,
    region: c.region,
    budget: c.budget_amount,
    budgetBasis: c.budget_basis,
    photo: c.photo_url,photoCredit:c.photo_credit,photoSource:c.photo_source,budgetCurrency:c.budget_currency,budgetCheckedAt:c.budget_checked_at,checkedAt:c.checked_at,
    why: c.why_short || c.summary,
    baseScore: c.original_metric_score,
    scores: Object.fromEntries(KEYS.map((k) => [k, c[k] ?? null])),
    visa: {
      code: c.entry_type || "unknown",
      label: c.entry_label || "待核验",
      detail: c.entry_detail || "资料待补",
    },
    lat: c.latitude,
    lon: c.longitude,
    timeZone: c.timezone,
    climateModels: [...(climateModels.get(c.id) || [])],
    months: Array.from({ length: 12 }, (_, i) => {
      const m = monthly.get(c.id)?.find((x) => x.month === i + 1);
      const t = weather.get(c.id + ":" + (i + 1));
      return {
        month: i + 1,
        status: m?.suitability || "unknown",
        meanC: t?.mean_c ?? null,
        highC: t?.high_c ?? null,
        rainMm: t?.rain_mm ?? null,
      };
    }),
  }));
}
const icon = (name) => {
  const paths = { cards:'<rect x="3" y="3" width="5" height="5" rx="1"/><rect x="12" y="3" width="5" height="5" rx="1"/><rect x="3" y="12" width="5" height="5" rx="1"/><rect x="12" y="12" width="5" height="5" rx="1"/>', list:'<path d="M7 5h10M7 10h10M7 15h10M3 5h.01M3 10h.01M3 15h.01"/>', plus: '<path d="M10 4v12M4 10h12"/>', close:'<path d="m5 5 10 10M15 5 5 15"/>', search:'<circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4 4"/>', sliders:'<path d="M3 6h14M3 14h14"/><circle cx="7" cy="6" r="2"/><circle cx="13" cy="14" r="2"/>', share:'<path d="M10 13V3m-4 4 4-4 4 4M4 11v6h12v-6"/>', map:'<path d="m3 5 5-2 4 2 5-2v12l-5 2-4-2-5 2V5Zm5-2v12m4-10v12"/>', command:'<path d="M7 7V4a2 2 0 1 0-2 2h9a2 2 0 1 0-2-2v12a2 2 0 1 0 2-2H5a2 2 0 1 0 2 2V7Z"/>', assistant:'<path d="M4 4h12v9H9l-5 4V4Z"/><path d="M7 8h6"/>', minus:'<path d="M4 10h12"/>', undo:'<path d="m7 4-4 4 4 4M3 8h8a5 5 0 0 1 0 10"/>' };
  return `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
};
// Deep links are regular GET requests. They also work without the client bundle.
function rankingIntro(compact, catalog) {
  const {month,id,guideSlug,methodology} = SEASONAL_VIEW;
  const {top,picks,count,withinBudget,all,budget,domestic} = monthlyPicks(catalog,currentEdition);
  const [first,...alternatives] = picks;
  const cityLink = c => `<a href="${esc(c.path)}" data-fixed-month>${esc(c.name)}</a>`;
  const lead = first ? `<h1 id="rank-hero-title">${month} 月首选 · ${esc(first.name)}</h1>
    <p class="pick-data"><span>月参考 ${first.cost}</span><span>均温 ${first.temperature}</span><span>降水 ${first.rain}</span></p>
    <p class="rank-hero-lede">${esc(first.advice||first.fit||'对照这个月的气温和花费，看看适不适合你。')}</p>`
    : '<h1 id="rank-hero-title">按出发月份选城市</h1>';
  const rows = alternatives.map(c => `<li><a href="${esc(c.path)}" data-fixed-month>
    <strong>${esc(c.name)}</strong><span>${esc(c.fit||c.temperature)}</span><b>${c.cost}</b>
    <small>${esc(c.advice||c.warning||c.temperature)}</small>
  </a></li>`).join('');
  const local = picks.find(c=>c.domestic);
  const details = top.map((c,i) => `<li>
    <div><span>${i+1}.</span> ${cityLink(c)} <b>${c.cost}</b></div>
    <div>${c.temperature} · ${c.rain}</div>
    <div>${c.fit?`<strong>${esc(c.fit)}</strong>　`:''}${c.advice ? esc(c.advice)+' ' : ''}${esc(c.warning||'')}</div>
  </li>`).join('');
  return `<section class="rank-hero" data-hero data-compact="${compact}" aria-labelledby="rank-hero-title">
    <div class="rank-cover"><div class="rank-hero-scene">${sceneFigure('work-by-the-lake', {className:'rank-hero-figure', sizes:'(max-width:900px) 100vw, 650px', priority:true})}</div>
    <div class="rank-hero-copy">
      <p class="rank-hero-kicker"><span>数字游民选城指南</span> <span>${id.replace('-',' . ')}</span></p>
      ${lead}
      <div class="rank-hero-actions">
        ${first?`<a class="rank-hero-cta" href="${esc(first.path)}" data-fixed-month>读${esc(first.name)}攻略</a>`:''}
        <a href="#ranking-search-form">按条件选城 ↓</a>
      </div>
    </div></div>
    ${rows?`<div class="pick-alternatives"><h2>换个条件，去哪住？</h2><ul>${rows}</ul></div>`:''}
  </section>
  ${top.length?`<section class="month-guide" aria-label="${month} 月选城资源">
    <details class="month-choices"><summary>${month} 月${top.length===10?'十城':'城市'}推荐与提醒</summary>
      <p>这里按本期综合分排序。下方「自由选城」可以在全部城市里另选。金额为历史月花费，气温和月降水取 2023–2025 年同期平均。</p>
      <ol>${details}</ol>
      ${local?`<p>国内六千元以内　${cityLink(local)} ${local.cost}　${esc(local.advice)}</p>`:''}
      <p>入境按中国大陆普通护照，另查工作许可。<a href="${methodology}">逐城核对记录</a> · <a href="/about/">评分和价格来源</a></p>
    </details>
    <nav aria-label="本期选城">
      <a data-month-view href="${esc(all)}">当季 ${count} 城</a>
      <a data-month-view href="${esc(budget)}">¥6,000 内 · ${withinBudget} 城</a>
      <a data-month-view href="${esc(domestic)}">国内 ¥6,000 内</a>
      <a href="/guides/${guideSlug}/">${month} 月攻略</a>
    </nav>
  </section>`:''}`;
}

export async function rankingPage(env, url) {
  return rankingPageFromData(await loadRankings(env), url);
}
// The live database and public outage snapshot render the same URL state.
export function rankingPageFromData(catalog, url) {
  const data = withRainCounts(withEditionTips(catalog));
  const state = parseState(url), ranked = rankCities(data, state), visible = ranked.slice(0, state.limit);
  const filters = additionalFilters(state);
  const selectedPreset = preset => KEYS.every(key => state.weights[key] === preset.weights[key]) && (!preset.month || state.month === preset.month) && (preset.warm ? state.warm && !state.visa : !state.warm) && (preset.visa ? state.visa === preset.visa : !state.visa);
  const option = (value,label,current) => `<option value="${esc(value ?? '')}"${String(value ?? '') === String(current ?? '') ? ' selected' : ''}>${label}</option>`;
  const presets = Object.entries(UI_PRESETS).filter(([,preset]) => !preset.filterOnly);
  const selectedKey = presets.find(([,preset]) => selectedPreset(preset))?.[0] || '';
  const mobilePresets = `<select id="rank-preset" aria-label="切换排序预设"><option value="" disabled${selectedKey ? '' : ' selected'}>自定义</option>${presets.map(([key,p]) => option(key,esc(p.label),selectedKey)).join('')}</select>`;
  const slider = key => `<label class="weight-control" for="weight-${key}"><span><span>${LABELS[key]}</span><output aria-live="off" for="weight-${key}" id="output-${key}">${state.weights[key]}</output></span><input id="weight-${key}" type="range" min="0" max="100" step="0.25" value="${state.weights[key]}" data-weight="${key}" aria-label="${LABELS[key]}权重"></label>`;
  // Server fallback for explicit filter links. The early startup script also
  // chooses the presentation for returning visitors before markup can paint.
  const heroCompact = !!stateParams({...state, limit: 40}).toString();
  const hero = springFestival(data) + rankingIntro(heroCompact, data);
  const topicScenes = `<nav class="rank-scene-topics" aria-label="旅居专题"><a class="scene-topic scene-topic-wide" href="/guides/${SEASONAL_VIEW.guideSlug}/">${sceneFigure('coastal-workday', {className: 'scene-topic-figure', sizes: '(max-width:700px) 92vw, 38vw'})}<span class="scene-topic-copy"><strong>${SEASONAL_VIEW.month} 月去哪旅居</strong><small>当季目的地、住房与远程办公</small></span></a><a class="scene-topic" href="/guides/beijing-time-remote-work/">${sceneFigure('neighborhood-cafe', {className: 'scene-topic-figure', sizes: '(max-width:700px) 92vw, 28vw'})}<span class="scene-topic-copy"><strong>按北京时间上班</strong><small>时差与会议时间怎么安排</small></span></a><div class="scene-topic-links"><strong>更多旅居专题</strong><a href="${rainPath}">16 城逐日降水</a><a href="/guides/kitchen-rent-break-even/">厨房房差计算器</a><a href="/guides/arrival-meeting-time/">落地与开会时间</a><a href="/guides/monthly-budget-5000/">月预算 5000 元</a><a href="/guides/chinese-passport-long-stay/">中国护照长住</a></div></nav>`;
  const budgetMonth=displayMonth(state);
  const body = `<link rel="stylesheet" href="/ranking-controls.css"><link rel="stylesheet" href="/ranking-presentation.css"><link rel="stylesheet" href="/ranking-seasons.css"><script src="/ranking-startup.js" data-compact="${heroCompact}"></script><div id="ranking-root" class="rank-app" data-budget="${state.budget||''}" data-budget-currency="${state.budgetCurrency}">${hero}${filmTeaser()}${workday(data)}<p data-ranking-readiness role="status">正在恢复选城偏好…</p><div data-ranking-controls inert aria-busy="true">
  <section class="ranking-toolbar" aria-label="城市排行与搜索"><div class="rank-heading"><h2><span data-rank-month>${budgetMonth} 月</span><span class="rank-city-word"> · </span>自由选城</h2><a data-issue-budget${state.budgetCurrency==='CNY'&&state.budget===6000 ? ' hidden' : ''} href="/?budget=6000&amp;budgetCurrency=CNY&amp;month=${budgetMonth}${budgetMonth===SEASONAL_VIEW.month?'&amp;season='+SEASONAL_VIEW.id:''}">${budgetMonth} 月 · ¥6,000 以内 <span aria-hidden="true">↗</span></a><a class="rain-compact" href="${rainPath}">降水日历 ↗</a></div><div class="rank-toolbar-actions"><form id="ranking-search-form" action="${url.pathname}" method="get" role="search"><label class="sr-only" for="rank-search">搜索城市或国家</label>${icon('search')}<input id="rank-search" name="q" type="search" autocomplete="off" placeholder="城市、国家" value="${esc(state.q)}"><kbd aria-hidden="true">/</kbd><button class="sr-only" type="submit">搜索</button></form><button type="button" class="rank-icon-button" id="open-command" aria-label="搜索城市或更改视角，快捷键 Command K" title="搜索与命令 · ⌘K">${icon('command')}</button><button type="button" class="rank-pill agent-launch" data-open-agent aria-controls="nomad-agent" aria-expanded="false" aria-label="打开选城助手">${icon('assistant')}<span>选城助手</span></button><button id="share-ranking" type="button" class="rank-icon-button" disabled aria-busy="true" aria-label="正在准备分享" title="正在准备分享">${icon('share')}</button><button id="toggle-map" type="button" class="rank-icon-button" aria-expanded="false" aria-controls="ranking-map-panel" aria-label="显示地图" title="显示地图">${icon('map')}</button></div></section>
  <div class="ranking-view-line"><span>按</span><button type="button" id="view-sort" data-open-weights class="rank-inline-button">${esc(viewLabel(state))}</button><span>排序</span><span class="view-separator" aria-hidden="true">·</span><p id="ranking-result-count" role="status" aria-live="polite">${ranked.length} 座城市</p><div class="rank-view-recovery"><button type="button" id="undo-ranking" class="rank-text-button" hidden>${icon('undo')}撤销</button><button type="button" id="reset-ranking" class="rank-text-button"${stateParams({...state,limit:40}).toString() ? '' : ' hidden'}>重置</button></div></div>
  <p class="rank-season-note" id="rank-season-note"${state.season === SEASONAL_VIEW.id ? '' : ' hidden'}>${esc(SEASONAL_VIEW.note)} <a href="${esc(SEASONAL_VIEW.methodology)}" target="_blank" rel="noopener noreferrer">本期依据 ↗</a></p><div class="rank-controls-line"><div class="rank-preset-viewport">${mobilePresets}<div class="preset-row" aria-label="预设视角">${presets.map(([key,p]) => `<button type="button" data-preset="${key}" class="preset-chip${selectedPreset(p) ? ' selected' : ''}" aria-pressed="${selectedPreset(p)}"${p.note ? ` title="${esc(p.note)}"` : ''}>${p.label}</button>`).join('')}</div></div><button type="button" id="entry-filters-toggle" class="rank-pill" aria-expanded="false" aria-controls="rank-filter-popover">入境条件</button><button type="button" id="toggle-filters" class="rank-pill" aria-expanded="false" aria-controls="rank-filter-popover">${icon('plus')}<span>筛选</span></button><button type="button" id="weights-toggle" data-open-weights class="rank-icon-button" aria-expanded="false" aria-controls="weights-dialog" aria-label="微调排名权重" title="微调权重">${icon('sliders')}</button></div>
  <div class="rank-results-toolbar"><div class="rank-quick-filters" aria-label="快捷筛选">${quickFilters(state).map(filter=>`<button type="button" class="rank-quick-chip${filter.selected?' selected':''}" data-quick-filter="${filter.key}" aria-pressed="${filter.selected}">${filter.label}${filter.detail?`<span>${filter.detail}</span>`:''}</button>`).join('')}</div><div class="rank-display-options">
    <select aria-label="排行月花费币种" id="rank-currency" data-filter-input="budgetCurrency">${option('USD','美元 $',state.budgetCurrency)}${option('CNY','人民币 ¥',state.budgetCurrency)}</select>
    <div class="rank-layout-switch" role="group" aria-label="城市显示方式"><button type="button" data-ranking-layout="cards" aria-pressed="true" aria-controls="ranking-list">${icon('cards')}<span>卡片</span></button><button type="button" data-ranking-layout="list" aria-pressed="false" aria-controls="ranking-list">${icon('list')}<span>列表</span></button></div></div></div>
  <div class="rank-month-context"><p id="ranking-month-context">${esc(monthContext(state))}</p><button type="button" class="rank-text-button" data-follow-current-month${state.month ? '' : ' hidden'}>跟随本月</button><a id="rank-cny-source" href="${RANKING_FX.source}" target="_blank" rel="noopener noreferrer"${state.budgetCurrency==='CNY'?'':' hidden'}>历史月花费 · ${RANKING_FX.date} ECB 汇率 ↗</a></div>
  <div id="active-ranking-filters" class="rank-active-filters" aria-label="已启用的筛选条件"${filters.length ? '' : ' hidden'}>${filters.map(filter => `<button type="button" class="rank-pill" data-remove-filter="${esc(filter.key)}" aria-label="移除筛选：${esc(filter.label)}">${esc(filter.label)}${icon('close')}</button>`).join('')}</div>
  ${rankingFilterMarkup(state,option,icon)}
  <dialog id="weights-dialog" class="rank-weights-dialog" aria-labelledby="weights-title"><div class="rank-dialog-heading"><div><p class="rank-eyebrow">你的排名视角</p><h2 id="weights-title">更看重什么？</h2></div><button type="button" data-close-weights class="rank-icon-button" aria-label="关闭权重微调">${icon('close')}</button></div><p class="rank-dialog-intro">拖动滑块，看看城市如何换位。</p><section id="weights-preview" class="rank-weights-preview" aria-label="按当前权重排列的前三座城市"><p>当前前三 <span>随权重变化</span></p><ol></ol></section><div class="rank-weights-scroll"><div id="weights-controls" class="weight-grid">${KEYS.map(slider).join('')}</div><div class="rank-weight-feedback"><output id="weights-result">${ranked.length} 座城市</output><span>按当前权重实时排序</span></div><details class="ranking-method"><summary>分数与数据说明</summary><p>默认偏好：安全30%、月花费25%、气候舒适度15%、游民氛围15%、网络10%、生活条件5%。省钱、网速、安全预设的主指标各占60%，其余共40%。综合分与自定义分均按加权均值计算，范围0–10。签证只参与筛选。</p><p>花费按历史月参考金额对数换算：$300为10分，每翻倍减2.5分，限0–10。气候按所选月份的历史气温、高温和雨量估算舒适度。未选月份时采用本月。游民氛围用城市坐标周围5公里的OpenStreetMap共享办公与咖啡馆数量，详见城市地图。尚未采集时沿用原社区分。网络保留原评分。气候或生活项缺失时按其余权重计算，其他有效项缺失则不评分。</p><a href="/about/">查看方法与来源</a></details></div><div class="rank-dialog-footer"><button type="button" id="reset-weights" class="rank-text-button">恢复默认权重</button><button type="button" data-close-weights class="rank-pill rank-solid">完成</button></div></dialog>
  <dialog id="rank-command" class="rank-command-dialog" aria-label="搜索城市与命令"><div class="rank-command-input">${icon('search')}<label class="sr-only" for="command-search">搜索城市或更改视角</label><input id="command-search" type="search" autocomplete="off" placeholder="城市、国家，或试试“签证”" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="command-results"><button type="button" data-close-command class="rank-icon-button" aria-label="关闭命令面板">${icon('close')}</button></div><div id="command-results" role="listbox" aria-label="搜索结果与命令"></div><p id="command-result-status" class="sr-only" role="status" aria-live="polite"></p><div class="rank-command-footer"><span>↑ ↓ 选择 · Enter 确认</span><span>Esc 关闭</span></div></dialog>
  </div><div class="ranking-body"><div class="ranking-loading" aria-hidden="true"><span></span><span></span><span></span></div><section class="ranking-list-panel" aria-label="城市排行榜" data-empty="${!ranked.length}"><div class="ranking-columns" aria-hidden="true"><span>名次</span><span></span><span>城市 / 为什么好</span><span>月花费</span><span>安全 /10</span><span>${displayMonth(state)}月舒适度</span><span>网络 /10</span><span>推荐月份</span><span>大陆护照</span><span>${isDefault(state.weights) ? '综合分' : '自定义分'}</span><span></span></div><aside id="ranking-directory" aria-label="仅供查阅的城市">${directoryMatches(data,state)}</aside><div id="ranking-list">${renderRankingList(visible,state)}</div><div id="ranking-empty" class="ranking-empty"${ranked.length ? ' hidden' : ''}><h2>换一个条件，看看更多可能</h2><p>暂时没有符合全部条件的城市。先去掉一个筛选，或包含资料待补的城市。已核读暂勿前往提醒的城市不参与推荐。</p><button type="button" class="rank-pill rank-solid" data-reset-all data-ranking-wait-control disabled>清除条件并恢复默认</button></div><a id="show-more-cities" class="load-more" href="${url.pathname}?${esc(stateParams({...state,limit:Math.min(360,state.limit+40)}).toString())}"${ranked.length > state.limit ? '' : ' hidden'}>再显示 40 座城市</a><div class="rank-data-notes"><a href="/destinations/">浏览全部城市资料</a><a href="/about/">数据与口径</a><a href="${RECOMMENDATION_POLICY_URL}" target="_blank" rel="noopener noreferrer">推荐排除规则与来源 ↗</a><p class="ranking-footnote">有暂勿前往提醒或入境资料标为“目前不可达”的城市不参与排名。月花费为历史参考。推荐月份沿用原资料，均温取2023–2025年历史值。入境资料待复核，详见筛选与城市详情。</p></div></section>
  <dialog id="ranking-map-panel" class="map-panel" aria-label="按国家探索城市"><div class="map-heading"><strong>从国家，找到城市</strong><span id="map-count">正在加载地图</span><button type="button" data-close-map class="rank-icon-button" aria-label="关闭地图">${icon('close')}</button></div><div id="map-stage" class="map-stage" aria-busy="true"><div class="map-skeleton" role="status"><span>正在载入国家地图…</span></div></div><div class="map-controls"><span class="map-guidance"><span>悬停预览，点击国家进入</span><span>点选预览，从栏目按钮进入</span></span><button type="button" id="map-zoom-in" aria-label="放大地图">${icon('plus')}</button><button type="button" id="map-zoom-out" aria-label="缩小地图">${icon('minus')}</button><button type="button" id="map-reset" aria-label="复位地图">复位</button></div><div id="map-selection" class="map-selection"><strong>想去哪个国家？</strong><p>悬停地图预览城市，点击国家进入栏目。也可以从国家选择器开始。</p></div><span id="map-country-status" class="sr-only" role="status" aria-live="polite"></span><p class="map-attribution">Natural Earth · GeoNames <span>位置与温度均保留来源</span></p></dialog></div>
  <section class="rank-example" aria-label="一月选城示例">
    ${rainFeature(data)}
    <a class="rank-issue-link" href="/?budget=6000&amp;budgetCurrency=CNY&amp;month=1">一月 · ¥6,000 以内 →</a>
  </section>
  ${topicScenes}
  <noscript><p class="notice">当前显示服务端排行。开启 JavaScript 可调整排名与使用地图。城市详情与对比仍可直接访问。</p></noscript></div><script id="ranking-data" type="application/json">${JSON.stringify(packRankingData(data)).replace(/</g,'\\u003c')}</script>`;
  return { ranking:true, title:'数字游民城市指南与排行', description:'用人民币或美元筛选历史月花费，逐月看气候、对比两座城市，查入境条件与远程办公资料。',path:'/',active:'cities',indexable:!url.search,body };
}

export async function rankedComparison(env, key, url) {
  const slugs = key.split("-vs-");
  if (slugs.length !== 2 || slugs[0] === slugs[1]) return null;
  const canonical = [...slugs].sort().join("-vs-");
  if (canonical !== key) return { redirect: "/compare/" + canonical + "/" + (url?.search || "") };
  const data = await loadRankings(env);
  const a = data.find((c) => c.slug === slugs[0]),
    b = data.find((c) => c.slug === slugs[1]);
  if (!a || !b) return null;
  const credits = await rows(env.DB, 'SELECT slug,photo_credit,photo_source FROM cities WHERE slug IN (?,?)', [a.slug,b.slug]);
  for (const city of [a,b]) { const credit=credits.find(row=>row.slug===city.slug);city.photoCredit=credit?.photo_credit;city.photoSource=credit?.photo_source; }
  const requestedMonth = Number(url?.searchParams.get('month'));
  const month = Number.isInteger(requestedMonth)&&requestedMonth>=1&&requestedMonth<=12 ? requestedMonth : displayMonth({});
  const article=comparisonArticle(key);
  const body = article?renderComparisonArticle(article,a,b,month):comparisonBody(a,b,month);
  const editorial = await env.DB.prepare(
    "SELECT status FROM editorial_pages WHERE kind='comparison' AND slug=?",
  )
    .bind(key)
    .first();
  return {
    ...comparisonMetadata(a,b,{origin:env.SITE_ORIGIN||url?.origin||'http://127.0.0.1:8787',month,indexable:editorial?.status==='published'&&!url?.search}),
    body,
  };
}
