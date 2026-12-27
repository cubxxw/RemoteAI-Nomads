import cities from '../data/rain-calendar.json' with {type:'json'};
import {firstPair, rainPath, summarize} from '../public/modules/rain-calendar.js';

// The two ribbons are all 93 UTC days in order, split into years.
export function rainFeature() {
  const rows = [firstPair.a,firstPair.b].map(slug=>{
    const city = cities[slug];
    const {days,total} = summarize(city,1);
    const strip = days.map(year=>`<span>${Array.from(year,d=>`<i class="drop-${d}"></i>`).join('')}</span>`).join('');
    return `<div class="rain-sample"><span>${city.name}</span><span class="rain-strips" aria-hidden="true">${strip}</span><b>${total} 天</b></div>`;
  }).join('');
  return `<a class="rain-feature" href="${rainPath}">
    <span class="rain-eyebrow">一月选城 · 16 城降水日历 <span>2023 – 2025</span></span>
    <strong><span class="rain-cities">清迈和岘港，</span><span class="rain-similar">同样约 <span class="rain-temp">22°C</span>，</span><wbr>差了多少雨？</strong>
    <span class="rain-caption">三个一月共 93 天，绿色标出日降水 ≥ 1 mm 的日子</span>
    <div class="rain-samples">${rows}</div>
    <span class="rain-lead">查看 16 城全年降水日历 <span aria-hidden="true">↗</span></span>
  </a>`;
}
