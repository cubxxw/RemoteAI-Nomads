import festival from '../data/spring-festival-2027.json' with {type:'json'};
import {festivalActive, festivalCities, festivalNote} from '../src/spring-festival.js';
import {featuredFilm as film, films} from '../src/monthly-film.js';
import {monthlyPicks} from '../src/monthly-picks.js';
import {climateStrip} from './readme-climate.mjs';
import {RANKING_FX, monthlyReference} from '../public/modules/budget-currency.js';
import {climateComfort} from '../public/modules/places.js';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseState, rankCities, SEASONAL_VIEW, stateParams, flag, PRESETS, esc } from '../public/modules/ranking.js';
import { UI_PRESETS, quickFilters } from '../public/modules/rank-controls.js';
import { recommendationEligible } from '../public/modules/recommendation-policy.js';
import { JANUARY_START, JANUARY_END, januaryExample, DOMESTIC_START, DOMESTIC_END, NEEDS_START, NEEDS_END, DOMESTIC_COUNT, domesticRecommendations, recommendationViews, renderDomesticBlock, renderNeedsBlock } from './readme-discovery.mjs';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const GROUP_KEYS = ['default', 'budget', 'internet', 'visa', 'safe'];
export const START = '<!-- seasonal:table:start -->';
export const END = '<!-- seasonal:table:end -->';
export const CHANGES_START = '<!-- seasonal:changes:start -->';
export const CHANGES_END = '<!-- seasonal:changes:end -->';
export const BANNED_TERMS = ['先确认','别预设','不能视为','仅供参考','核读','旧资料','旧评分','不是 Mbps','并非四个平台'];
export const MAX_REASON_LENGTH = 25;
export const TOP_COUNT = 10;
const siteOrigin = 'https://roamorrow.com/nomads';
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const normalized = value => String(value).normalize('NFKC').replace(/\s/g,'').toLowerCase();
const temperature = city => Math.round(city.months[SEASONAL_VIEW.month - 1].meanC) + '°C';
const cost = city => '$' + Math.round(city.budget).toLocaleString('en-US');
const visaLabels = {domestic:'境内',visa_free:'免签',evisa:'电子签',arrival:'落地签',visa_required:'需签证',permit:'需许可'};

export function assertReaderCopy(text) {
  const banned = BANNED_TERMS.find(term=>normalized(text).includes(normalized(term)));
  if (banned) throw new Error('README文案含禁用词：'+banned+'，请改写短评。');
}

// Editorial text supplies context and citations, never the membership or order.
function reviewedProfiles(catalog, editorial) {
  if (!Array.isArray(catalog) || !catalog.length) throw new Error('公开城市快照为空。');
  if (editorial?.version !== 1 || editorial.month !== SEASONAL_VIEW.id || !datePattern.test(editorial.checked_at)) {
    throw new Error('本期短评的版本、月份或核读日期与网站不一致。');
  }
  const profiles = new Map();
  for (const profile of editorial.cities || []) {
    if (!slugPattern.test(profile.slug) || profiles.has(profile.slug) || typeof profile.summary !== 'string' || profile.summary.length < 10 || profile.summary.length > 120 || !datePattern.test(profile.read_at) || !datePattern.test(profile.checked_at)) {
      throw new Error('本期城市短评的标识、长度或核读日期不合法。');
    }
    if (!Array.isArray(profile.sources) || !profile.sources.length) throw new Error(`缺少 ${profile.slug} 的公开来源。`);
    for (const source of profile.sources) {
      let url;
      try { url = new URL(source.url); } catch { throw new Error(`来源链接无效：${profile.slug}`); }
      if (url.protocol !== 'https:' || url.username || url.password || !source.title || !source.read_scope || !datePattern.test(source.read_at)) {
        throw new Error(`来源读取范围或链接不完整：${profile.slug}`);
      }
    }
    profiles.set(profile.slug, profile);
  }
  return profiles;
}
export function seasonalGroups(catalog, editorial) {
  const profiles=reviewedProfiles(catalog,editorial);
  return GROUP_KEYS.map(key => {
    const preset = UI_PRESETS[key];
    if (!preset) throw new Error(`网站缺少预设：${key}`);
    const state = {
      ...parseState(new URL(`/?month=${SEASONAL_VIEW.month}&season=${SEASONAL_VIEW.id}`, siteOrigin)),
      weights: { ...preset.weights },
      warm: !!preset.warm,
      visa: preset.visa || '',
    };
    // These five views retain the dated month; a winter preset is not one of them.
    if (preset.month && preset.month !== SEASONAL_VIEW.month) throw new Error(`预设 ${key} 改变了本期月份。`);
    const ranked = rankCities(catalog, state);
    if (ranked.length < 5) throw new Error(`预设 ${key} 不足五个结果，需人工复核后再生成。`);
    const cities = ranked.slice(0, 5).map(city => {
      const profile = profiles.get(city.slug);
      if (!profile) return {...city,editorial:{summary:`${temperature(city)}，月参考${cost(city)}`,sources:[],read_scope:'catalog_metrics_only'}};
      return { ...city, editorial: profile };
    });
    return { key, label: preset.label, state, url: `${siteOrigin}/?${stateParams(state)}`, total: ranked.length, cities };
  });
}

function editionState() {
  return parseState(new URL(`/?month=${SEASONAL_VIEW.month}&season=${SEASONAL_VIEW.id}`,siteOrigin));
}

export function chooseReason(city, note, profile) {
  const errors=[];
  for (const candidate of note?.reasons || []) {
    try {
      if (typeof candidate.text !== 'string' || /[\r\n|<>\[\]`*#]/.test(candidate.text)) throw new Error('需要单行纯文本');
      const text=candidate.text.replaceAll('{temperature}',temperature(city)).replaceAll('{cost}',cost(city));
      assertReaderCopy(text);
      if (!text.trim() || [...text].length>MAX_REASON_LENGTH || /[{}]/.test(text)) throw new Error('短评须为1–25字');
      if (text.split(/[。！？!?]/).filter(part=>part.trim()).length>1) throw new Error('短评只保留一句话');
      if (!Array.isArray(candidate.facts) || !candidate.facts.length) throw new Error('缺少城市事实');
      for (const fact of candidate.facts) {
        const token=fact.kind==='climate' ? temperature(city) : fact.kind==='cost' ? cost(city) : fact.token;
        if (fact.kind==='source') {
          const source=profile.sources.find(source=>source.url===fact.url);
          if (!source || /search/i.test(source.read_scope) || !/(?:opened|已打开|已读)/.test(source.read_scope) || !token || [...token].length<2 || [city.name,city.nameEn,city.slug,profile.name_zh].includes(token)) throw new Error('地点事实需要已读取的城市来源');
        } else if (!['climate','cost'].includes(fact.kind)) throw new Error('未知事实类型');
        if (!token || !text.includes(token)) throw new Error('短评未包含对应城市事实');
      }
      return text;
    } catch(error) { errors.push(error.message); }
  }
  throw new Error(`${city.slug}没有合格短评，请重写：${errors.join('；') || '未提供候选文案'}`);
}

export function seasonalTopTen(catalog, editorial, edition) {
  const profiles=reviewedProfiles(catalog,editorial);
  if (edition?.version!==1 || edition.month!==editorial.month || !datePattern.test(edition.updated_at)) throw new Error('README期号或更新时间与网站不一致。');
  if (new Set(catalog.map(city=>city.slug)).size!==catalog.length) throw new Error('公开目录存在重复城市。');
  const notes=new Map();
  for (const note of edition.city_notes || []) {
    if (!slugPattern.test(note.slug) || notes.has(note.slug)) throw new Error('README城市短评标识重复或不合法。');
    for (const source of note.sources || []) {
      const url=new URL(source.url);
      if (url.protocol!=='https:' || url.username || url.password || !source.title || !datePattern.test(source.read_at) || source.read_scope!=='opened_official_tourism_body') throw new Error('README补充来源须为已读取的官方正文。');
    }
    notes.set(note.slug,note);
  }
  const cities=rankCities(catalog,editionState()).slice(0,TOP_COUNT);
  if (cities.length!==TOP_COUNT) throw new Error('本期不足十城，需补充资料后生成。');
  const reasons=new Set();
  return cities.map(city=>{
    const mean=city.months[SEASONAL_VIEW.month-1]?.meanC;
    if (!Number.isFinite(city.budget) || city.budget<=0 || !Number.isFinite(mean) || !visaLabels[city.visa?.code] || !/^[A-Z]{2}$/.test(city.countryCode)) throw new Error(city.slug+'缺少表格所需的消费、气候或入境字段。');
    const profile=profiles.get(city.slug);
    // A new ranking result may have no researched editorial profile. Use only
    // its dated numeric catalog fields in that case, never invent an experience.
    const note=notes.get(city.slug);
    const reason=note&&profile?chooseReason(city,note,{...profile,sources:[...profile.sources,...(note?.sources||[])]}):`${temperature(city)}，月参考${cost(city)}`;
    if (reasons.has(reason)) throw new Error('不同城市不得重复使用同一句短评。');
    reasons.add(reason);
    return {...city,reason};
  });
}

function festivalReadme(catalog) {
  if (!festivalActive(SEASONAL_VIEW.id)) return [];
  const rows = festivalCities(catalog);
  if (rows.length !== festival.cities.length) throw Error('春节目的地缺失或受限，须重新审核推荐。');
  const entry = c => `- **[${c.name} · ${c.event}](${siteOrigin}${c.path})**　${c.when}。二月 ${c.temperature}，${c.cost}。<br>
  ${c.crowd}（${c.scope}）。`;
  return [
    '## 2027 春节去哪儿',
    '',
    `**${festival.lead}** [内地假期安排](${festival.holidayUrl})　${festival.holiday}`,
    '',
    '**已公布日期**　时间按当地。槟城庙会正赶上内地补班，13 日返程就错过了。',
    '',
    rows.filter(c=>c.confirmed).map(entry).join('\n'),
    '',
    '**春节场次待核**　想看非遗、逛庙会或带孩子看灯，可以先留意这四处。',
    '',
    rows.filter(c=>!c.confirmed).map(entry).join('\n'),
    '',
    `${festivalNote}月费为历史估算，二月气温为 2023–2025 年同期均值。春节短租另询。`,
    '',
    `[官网看活动、降雨与错峰建议](${siteOrigin}/#spring-festival) · [逐城来源与统计范围](research/2026-12-31-spring-festival.md)（${festival.checkedOn}）`,
    '',
  ];
}

export function renderSeasonalBlock(catalog,editorial,edition) {
  const cities=seasonalTopTen(catalog,editorial,edition);
  const [year,month]=edition.month.split('-').map(Number);
  const guideUrl=`${siteOrigin}/guides/${SEASONAL_VIEW.guideSlug}/`;
  const compareLabels = edition.featured.map(slug => {
    const city=catalog.find(item=>item.slug===slug);
    if (!city || !slugPattern.test(slug)) throw Error('缺少专题城市');
    return {slug, name:esc(city.name)};
  });
  const pairs=compareLabels.flatMap((a,i)=>compareLabels.slice(i+1).map(b=>{
    const key=[a.slug,b.slug].sort().join('-vs-');
    return `[对比${a.name}与${b.name}](${siteOrigin}/compare/${key}/?month=${month})`;
  }));
  const rankingUrl=`${siteOrigin}/?${stateParams(editionState())}`;
  const issue=monthlyPicks(catalog,editorial);
  const entries = issue.picks.map((c,index)=>{
    const label=c.domestic?'国内':index===0?'首选':'0'+(index+1);
    const reason=c.advice || '查看当地气候、历史开销和入境条件。';
    const rain=c.rain.replace(' mm','&nbsp;mm');
    return `**${label} · [${esc(c.name)}](${siteOrigin}${c.path})**　${c.cost} · ${c.temperature} · ${rain}<br>\n**${esc(c.fit||'出发建议')}**　${esc(reason)}`;
  });
  const lines = [
    START,
    `## ${year} 年 ${month} 月去哪住？`,
    '',
    `RemoteAI Nomads 收录 **${catalog.length} 城**<br>\n[当季 ${issue.count} 城](${rankingUrl}) · [¥6,000 内 ${issue.withinBudget} 城](${siteOrigin}${issue.budget}) · [国内同预算](${siteOrigin}${issue.domestic})`,
    '',
    '**综合前三与国内备选**　历史月花费、月均温、月降水量。天气取 2023–2025 年同期平均。',
    '',
    entries.join('\n\n'),
    '',
    `[${month} 月攻略](${guideUrl})　·　[逐城来源](guides/seasonal-${edition.month}.md)　·　[租房与工位](research/2026-12-29-workday.md)　·　[官网选城](${siteOrigin}/)`,
    '',
    ...festivalReadme(catalog),
    `## [${film.id.replace('-', '.')} 短片 · ${film.title}](${siteOrigin}${film.path})`,
    '',
    `[![播放短片 · ${film.question}（${film.length}）](web/public${film.path}banner.webp)](${siteOrigin}${film.path})`,
    '',
    `[按城市看](${siteOrigin}${film.path}#chapters) · [直接播放 MP4](${siteOrigin}${film.path}tour.mp4) · [资料与照片署名](${film.source})`,
    '',
    ...films.filter(issue=>issue.id>film.id).flatMap(issue=>[`[${issue.theme==='spring-festival'?'春节专题短片':'下期短片'} · ${issue.title}](${siteOrigin}${issue.path})${issue.budget===null?'（春节住房预算待询）':''}`,'']),
    '## 每月十城',
    '',
    `**${month} 月综合推荐**　先筛适合当月出发的城市，再按安全、花费、气候、游民氛围、网络和生活条件排序。[排序方法](web/docs/data-and-methods.md) · [看${month}月全部推荐](${rankingUrl})`,
    '',
    '舒适度满分 10 分。入境标签按中国大陆普通护照，免签不等于可以工作。[查停留和工作许可](guides/entry-and-work.md)',
    '',
    `<table aria-label="${year}年${month}月十城推荐">`,
    `<thead><tr><th scope="col" width="396">城市与月费</th><th scope="col" width="394">${month}月舒适度</th></tr></thead>`,
    '<tbody>',
  ];
  for (const [i,city] of cities.entries()) {
    const link = `<a href="${siteOrigin}/cities/${city.slug}/?month=${month}">${esc(city.name.replace(/（[^）]*）/g,''))}</a>`;
    const amount = monthlyReference(city.budget,'CNY');
    const comfort = climateComfort(city.months[month-1]).toFixed(1);
    const temp = temperature(city);
    const clauses = city.reason.split('，');
    if (clauses.length > 1 && clauses[0] === temp) clauses.shift();
    const note = clauses.map(esc).join(/^[A-Za-z]+$/.test(clauses[0]) ? ' ' : '，');
    const position = i+1;
    const fit=issue.top[i].fit;
    const label=fit?`<strong>${esc(fit)}</strong><br>`:'';
    lines.push(`<tr><td>${position}&nbsp;${link}<br>${flag(city.countryCode)}${visaLabels[city.visa.code]}<br><strong>${amount}</strong> ≈${cost(city)}</td><td>${label}${temp} · ${comfort}分<br>${note}</td></tr>`);
  }
  lines.push('</tbody>','</table>','',
    `${edition.updated_at} 按本月历史气候重算；本轮读取范围见逐城来源。历史月花费的房型和包含项不统一，按 [${RANKING_FX.date} 欧洲央行汇率](${RANKING_FX.source})换算。网络评分来自历史资料，订房前还要在房间里试网。`,'',
    `### ${month} 月资源 · 三城怎么选`,'',
    `[![三城全年气温曲线与${month}月历史花费](docs/images/nomads-climate.svg)](${guideUrl})`,'',
    `圆点标出${month}月均温，${compareLabels.map(({slug,name})=>name+' '+catalog.find(c=>c.slug===slug).months[month-1].meanC.toFixed(1)+'°C').join('，')}。横轴从一月到十二月，纵轴统一为 10–35°C。`,'',
    pairs.join(' · '),'',END);
  const block=lines.join('\n');assertReaderCopy(block);return block;
}

// Keep the old markers so existing editions can be updated safely, without
// restoring the maintenance notes the owner removed from the public README.
export function renderChangesBlock() { return CHANGES_START+'\n'+CHANGES_END; }

function bounds(text,start,end) {
  const a=text.indexOf(start),b=text.indexOf(end);
  if (text.split(start).length!==2 || text.split(end).length!==2 || a<0 || b<a) throw new Error('README区块标记缺失、重复或顺序错误。');
  return {a,b:b+end.length};
}
export function replaceSeasonalBlock(readme,block,start=START,end=END) {
  const old=bounds(readme,start,end),next=bounds(block,start,end);
  if (next.a!==0 || next.b!==block.length) throw new Error('生成内容越过区块标记。');
  return readme.slice(0,old.a)+block+readme.slice(old.b);
}
export function replaceSeasonalBlocks(readme,table,changes,discovery=[]) {
  const blocks=[{start:START,end:END,block:table},{start:CHANGES_START,end:CHANGES_END,block:changes},...discovery];
  const ranges=blocks.map(({start,end})=>bounds(readme,start,end)).sort((a,b)=>a.a-b.a);
  if (ranges.some((range,index)=>index>0 && ranges[index-1].b>range.a)) throw new Error('README区块标记不可嵌套或交叉。');
  return blocks.reduce((text,{block,start,end})=>replaceSeasonalBlock(text,block,start,end),readme);
}

export async function generateSeasonalReadme({
  readmePath=resolve(webRoot,'../README.md'),
  rankingsPath=resolve(webRoot,'public/published-pages/rankings.json'),
  editorialPath=resolve(webRoot,`data/seasonal-${SEASONAL_VIEW.id}.json`),
  editionPath=resolve(webRoot,`data/readme-${SEASONAL_VIEW.id}.json`),
}={}) {
  const [original,rawCatalog,rawEditorial,rawEdition]=await Promise.all([readFile(readmePath,'utf8'),readFile(rankingsPath,'utf8'),readFile(editorialPath,'utf8'),readFile(editionPath,'utf8')]);
  const catalog=JSON.parse(rawCatalog),editorial=JSON.parse(rawEditorial),edition=JSON.parse(rawEdition);
  const table=renderSeasonalBlock(catalog,editorial,edition),changes=renderChangesBlock(catalog,editorial,edition);
  const updated=replaceSeasonalBlocks(original,table,changes,[
    {start:'<!-- reading:start -->',end:'<!-- reading:end -->',block:[
      '<!-- reading:start -->',
      `**${festivalActive(SEASONAL_VIEW.id)?'[春节](#2027-春节去哪儿)　':''}[${SEASONAL_VIEW.month} 月十城](#每月十城)　[国内](#国内先看哪里)　[按需求选](#按你在意的选)　[工具](#出发前用得上的工具)**`,
      '<!-- reading:end -->',
    ].join('\n')},
    {start:JANUARY_START,end:JANUARY_END,block:januaryExample(catalog)},
    {start:DOMESTIC_START,end:DOMESTIC_END,block:renderDomesticBlock(catalog)},
    {start:NEEDS_START,end:NEEDS_END,block:renderNeedsBlock(catalog)},
  ]);
  assertReaderCopy(updated);
  const chartPath=resolve(webRoot,'../docs/images/nomads-climate.svg');
  const svg=climateStrip(catalog,edition);
  return {readmePath,original,updated,chartPath,svg};
}
async function main(args) {
  if (args.some(arg=>arg!=='--check') || args.length>1) throw new Error('用法：node scripts/update-seasonal-readme.mjs [--check]');
  const result=await generateSeasonalReadme();
  const existingChart=await readFile(result.chartPath,'utf8').catch(error=>{if(error.code!=='ENOENT')throw error;return '';});
  if (args.includes('--check')) {
    if(existingChart!==result.svg)throw Error('三城气温图已变化，请运行 npm run seasonal:readme。');
    if (result.original!==result.updated) throw new Error('README本月十城、国内推荐、需求分类或推荐区块与资料不一致，请运行 npm run seasonal:readme。');
    console.log('README十城、国内推荐、需求分类与推荐区块检查通过。');
  } else {
    if(existingChart!==result.svg) await writeFile(result.chartPath,result.svg);
    if (result.original!==result.updated) await writeFile(result.readmePath,result.updated);
    console.log(`README已同步${SEASONAL_VIEW.id}十城、国内推荐、需求分类与推荐区块。`);
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
