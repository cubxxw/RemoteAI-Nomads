import {monthlyReference} from '../public/modules/budget-currency.js';
import cities from '../data/rain-calendar.json' with {type:'json'};
import {firstPair, rainPath, summarize} from '../public/modules/rain-calendar.js';

// The two ribbons are all 93 UTC days in order, split into years.
export function rainFeature(catalog) {
  const rows = [firstPair.a,firstPair.b].map(slug=>{
    const city = cities[slug];
    const {days,total} = summarize(city,1);
    const strip = days.map(year=>`<span>${Array.from(year,d=>`<i class="drop-${d}"></i>`).join('')}</span>`).join('');
    const price = catalog ? `<small>${monthlyReference(catalog.find(c=>c.slug===slug)?.budget,'CNY')}</small>` : '';
    return `<div class="rain-sample"><span>${city.name}${price}</span><span class="rain-strips" aria-hidden="true">${strip}</span><b>${total} 天</b></div>`;
  }).join('');
  if (catalog) return `<section class="rain-feature rain-preview" aria-label="清迈和岘港一月对比">
    <span class="rain-eyebrow">一月示例 · 历史月花费 <span>降水 2023–2025</span></span>
    <h2>同样约 <span class="rain-temp">22°C</span>，差了多少雨？</h2>
    <div class="rain-samples">${rows}</div>
    <p class="rain-caption">三个一月共 93 天，深色格为日降水 ≥ 1 mm。</p>
    <div class="rain-links"><a href="/compare/chiang-mai-vs-da-nang/?month=1" data-fixed-month>对比两城开销 ↗</a><a href="${rainPath}">16 城降水日历 ↗</a></div>
  </section>`;
  return `<a class="rain-feature" href="${rainPath}">
    <span class="rain-eyebrow">一月选城 · 16 城降水日历 <span>2023 – 2025</span></span>
    <strong><span class="rain-cities">清迈和岘港，</span><span class="rain-similar">同样约 <span class="rain-temp">22°C</span>，</span><wbr>差了多少雨？</strong>
    <span class="rain-caption">三个一月共 93 天，绿色标出日降水 ≥ 1 mm 的日子</span>
    <div class="rain-samples">${rows}</div>
    <span class="rain-lead">查看 16 城全年降水日历 <span aria-hidden="true">↗</span></span>
  </a>`;
}

// The ranking payload only needs monthly counts, not all 17,536 day bands.
const counts = new Map(Object.entries(cities).map(([slug, city])=>[
  slug, city.months.map((_,i)=>{
    const {total,size} = summarize(city,i+1);
    return [total,size];
  }),
]));
export const cityRainCounts = slug=>counts.get(slug);
export function withRainCounts(catalog) {
  return catalog.map(c=>counts.has(c.slug) ? {...c, rainCounts:counts.get(c.slug)} : c);
}
