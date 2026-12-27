// Shared by the guide, the homepage excerpt and the repository's chart.
import {sitePath} from './site-path.js';

export const rainPath = '/guides/rain-calendar/';
export const firstPair = {a:'chiang-mai', b:'da-nang', month:1, mm:1};
export const rainBands = ['不足 1 mm', '1 至不足 10 mm', '至少 10 mm'];

export function readPair(cities, query) {
  const params = new URLSearchParams(query);
  const pick = key => {
    const slug = params.get(key);
    return slug && Object.hasOwn(cities,slug) ? slug : firstPair[key];
  };
  const a = pick('a'), b = pick('b');
  const month = Number(params.get('month'));
  return {a, b:a !== b ? b : a === firstPair.b ? firstPair.a : firstPair.b,
    month:Number.isInteger(month) && month>=1 && month<=12 ? month : 1,
    mm:params.get('mm') === '10' ? 10 : 1};
}

export const tenth = value=>(Math.round(value*10)/10).toFixed(1);

export function summarize(city, month, mm=1) {
  const row = city.months[month-1];
  const counts = row.days.map(days=>Array.from(days).filter(d=>mm===10 ? d==='2' : d!=='0').length);
  return {...row, counts, total:counts.reduce((a,b)=>a+b,0), size:row.days.join('').length};
}

export function grid(row) {
  return row.days.map((days,y) => {
    const year = y+2023;
    const cells = Array.from(days, (band,d) =>
      `<i class="drop-${band}" title="${year} 年 · ${d+1} 日 · ${rainBands[band]}"></i>`).join('');
    return `<div class="rain-year"><span>${year}</span><span class="rain-days" aria-hidden="true">${cells}</span><b>${row.counts[y]} 天</b></div>`;
  }).join('');
}

// A text equivalent for the hover labels, also usable on touch screens.
function dayList(name, month, row) {
  const years = row.days.map((days,y)=>{
    const bands = rainBands.map((label,band)=>{
      const dates = Array.from(days,(value,i)=>Number(value)===band ? i+1 : null).filter(Boolean);
      return `<dt>${label}</dt><dd>${dates.length ? dates.join('、')+' 日' : '无'}</dd>`;
    }).join('');
    return `<h3>${name} · ${2023+y} 年 ${month} 月</h3><dl>${bands}</dl>`;
  }).join('');
  return `<div>${years}</div>`;
}

export function readings(cities, state, base) {
  const {a,b,month,mm} = state;
  const results = [a,b].map(slug=>summarize(cities[slug],month,mm));
  const panels = [a,b].map((slug,i)=>{
    const {name} = cities[slug], row = results[i];
    return `<section class="rain-city" aria-label="${name} ${month} 月">
      <div class="rain-metrics"><div><h3><a href="${sitePath('/cities/'+slug+'/?month='+month,base)}">${name} ↗</a></h3>
        <p>均温 ${tenth(row.mean)}°C · 月降水 ${tenth(row.mm)} mm</p></div>
        <strong>${row.total}<small> / ${row.size} 天</small></strong></div>
      ${grid(row)}
    </section>`;
  }).join('');
  const [l,r] = results, gap = l.total-r.total;
  const detail = gap===0 ? '两城达标天数相同' : cities[gap>0?a:b].name+'比'+cities[gap>0?b:a].name+'多 '+Math.abs(gap)+' 天';
  const path = '/compare/'+[a,b].sort().join('-vs-')+'/?month='+month;
  return `<div class="rain-panels" data-mm="${mm}">${panels}</div>
    <div class="rain-result"><p role="status">${month} 月的 ${l.size} 个样本日里，日降水 ≥ ${mm} mm 的天数，${detail}。</p>
    <a href="${sitePath(path,base)}">对比两城的花费与气候 ↗</a></div>
    <details class="rain-dates"><summary>${month} 月逐日明细（UTC）</summary>
      <div>${dayList(cities[a].name,month,l)}${dayList(cities[b].name,month,r)}</div>
    </details>`;
}
