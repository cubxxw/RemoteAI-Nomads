// GitHub supports external SVG charts but strips inline CSS from README tables.
// All three sparklines use the same 10–35 °C scale. No interpolation of missing data.
import {esc} from '../public/modules/ranking.js';
import {monthlyReference} from '../public/modules/budget-currency.js';

export function climateStrip(catalog, edition) {
  const month = Number(edition.month.slice(-2));
  if (!Number.isInteger(month) || month < 1 || month > 12) throw Error('Invalid chart month');
  const cities = edition.featured.map(slug=>catalog.find(city=>city.slug===slug));
  const colors = ['#226154','#a9572b','#345c7b'];
  if (cities.length!==3 || new Set(cities).size!==3) throw Error('Choose three distinct cities');
  const panels = cities.map((city,i)=>{
    if (!city || city.months.length!==12 || !Number.isFinite(city.budget)) throw Error('Incomplete featured city');
    const points=city.months.map(({meanC,month:m},j)=>{
      if (!Number.isFinite(meanC)||meanC<10||meanC>35||m!==j+1) throw Error('Check monthly coverage and chart scale');
      return [j*25,Math.round((35-meanC)*3.2*10)/10];
    });
    const [cx,cy]=points[month-1];
    const line=points.map(pair=>pair.join(',')).join(' ');
    return `<g transform="translate(${36+i*356} 0)" fill="#28211c">
      <text y="95" font-size="29" font-weight="600">${esc(city.name)}</text>
      <text x="78" y="94" font-size="17" fill="#645b50">${esc(city.nameEn)}</text>
      <text y="136" font-size="23" fill="${colors[i]}" font-weight="600">${city.months[month-1].meanC.toFixed(1)}°C</text>
      <text x="275" y="136" text-anchor="end" font-size="22">${monthlyReference(city.budget,'CNY')} / 月</text>
      <g transform="translate(0 156)" stroke="${colors[i]}">
        <path d="M0 80 L${line} V80 Z" fill="${colors[i]}" fill-opacity=".085" stroke="none"/>
        <path d="M0 80H275 M${cx} 0V80" stroke-opacity=".35" fill="none"/>
        <polyline points="${line}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
        <circle cx="${cx}" cy="${cy}" r="6" fill="${colors[i]}" stroke="#fbf7ef" stroke-width="2"/>
      </g>
      <g font-size="14" fill="#706356"><text y="260">1 月</text><text x="137.5" y="260" text-anchor="middle">年中</text><text x="275" y="260" text-anchor="end">12 月</text></g>
    </g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1060 288" width="1060" height="288" role="img" aria-labelledby="title desc" font-family="Inter, Arial, PingFang SC, Noto Sans CJK SC, sans-serif">
  <title id="title">${esc(edition.month)} · 三城旅居月历</title>
  <desc id="desc">从一月到十二月的历史月均温，纵轴统一为 10–35°C，圆点标出${month}月。金额按历史美元月参考换算。</desc>
  <rect width="1060" height="288" fill="#fbf7ef" rx="18"/>
  <path d="M351 72V255 M707 72V255 M36 54H1024" stroke="#dcd2c2"/>
  <text x="36" y="35" fill="#775333" letter-spacing="3" font-size="15" font-weight="600">ROAMORROW  /  ${esc(edition.month.replace('-',' · '))}</text>
  <text x="1024" y="35" text-anchor="end" fill="#665748" font-size="16">全年历史均温  ·  ${month} 月气温与月花费参考</text>
  ${panels.join('\n  ')}
</svg>\n`;
}
