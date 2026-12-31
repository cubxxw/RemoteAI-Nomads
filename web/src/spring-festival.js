import festival from '../data/spring-festival-2027.json' with {type:'json'};
import {monthlyReference} from '../public/modules/budget-currency.js';
import {recommendationEligible} from '../public/modules/recommendation-policy.js';
import {SEASONAL_VIEW} from '../public/modules/ranking.js';
import {esc, external} from './render.js';

export const festivalActive = issue => issue >= '2026-12' && issue <= '2027-02';
export const festivalNote = '往年人次的统计范围不同，不能直接比较拥挤程度或预测 2027 年客流。';
export const festivalBasis = '二月均温、月降水量取 2023–2025 年同期平均。月费沿用历史估算，春节短租另询。';

// Read the whole public catalog, independently of a visitor's month, budget or sort.
// Some domestic destinations have climate records but no complete monthly budget.
export function festivalCities(catalog) {
  const cities = new Map(catalog.map(city => [city.slug, city]));
  return festival.cities.flatMap(entry => {
    const city = cities.get(entry.slug);
    if (!city || !recommendationEligible(city) || SEASONAL_VIEW.excludedCountries.includes(city.countryCode)) return [];
    const {meanC:mean, rainMm} = city.months?.[1] ?? {};
    return [{
      ...entry, name:city.name, path:'/cities/'+entry.slug+'/?month=2',
      temperature:Number.isFinite(mean) ? mean.toFixed(1)+'°C' : '均温待补',
      rain:Number.isFinite(rainMm) ? rainMm.toFixed(1)+' mm' : '降水待补',
      cost:Number.isFinite(city.budget) ? '月费'+monthlyReference(city.budget,'CNY') : '月费待补',
    }];
  });
}

function festivalRow(city) {
  return `<li>
    <div><a href="${esc(city.path)}" data-fixed-month>${esc(city.name)} · ${esc(city.event)}</a>
      <span>${esc(city.when)}</span><small>${esc(city.temperature)} · ${esc(city.rain)} · ${esc(city.cost)}</small></div>
    <div>${esc(city.scene)}<span>${esc(city.tip)}</span></div>
    <div><strong>${esc(city.crowd)}</strong><small>${esc(city.scope)}</small>
      <div class="festival-sources">${city.links.map(([name,url])=>external(url,name)).join('')}</div></div>
  </li>`;
}

export function springFestival(catalog) {
  if (!festivalActive(SEASONAL_VIEW.id)) return '';
  const rows = festivalCities(catalog);
  if (!rows.length) return '';
  const group = (confirmed,title) => {
    const cities = rows.filter(city => city.confirmed === confirmed);
    return cities.length ? `<h2>${title}</h2><ul>${cities.map(festivalRow).join('')}</ul>` : '';
  };
  const full = rows.length === festival.cities.length;
  return `<details class="festival" id="spring-festival">
    <summary>
      <svg viewBox="0 0 70 72" width="70" height="72" fill="none" aria-hidden="true">
        <g stroke="#ffda89" stroke-width="1.5">
          <path d="M24 0v14m0 32v20m-3-16v12m6-12v12M56 0v5m0 25v14m-2-12v10m4-10v10"/>
          <ellipse cx="24" cy="30" rx="20" ry="16" fill="#d93625"/>
          <ellipse cx="24" cy="30" rx="11" ry="16"/><path d="M24 14v32"/>
          <ellipse cx="56" cy="17" rx="13" ry="11" fill="#f16432"/>
          <ellipse cx="56" cy="17" rx="6" ry="11"/>
          <path d="M16 14h16M16 46h16M51 6h10M51 28h10" stroke-width="4"/>
        </g>
      </svg>
      <strong>2027 春节去哪儿？</strong>
      <span>${full ? esc(festival.lead) : '查活动日期、往年人流和二月天气。'}</span>
      <b>对照 ${rows.length} 城</b>
    </summary>
    <div class="festival-body">
      <p>${external(festival.holidayUrl,'假期安排')}　${esc(festival.holiday)}活动均为当地时间。</p>
      <p>${festivalNote}${festivalBasis}</p>
      ${group(true,'已公布日期')}
      ${group(false,'春节场次待核，先别按往年日期订票')}
      <p>资料核对至 ${esc(festival.checkedOn)}。出发前复查主办方通知、通行手续和工位营业时间。旅游入境与工作许可须分开确认。<a href="/about/">查看气候和月费口径</a></p>
    </div>
  </details>`;
}
