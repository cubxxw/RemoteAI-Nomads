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
    return `<g transform="translate(0 ${90+i*102})" fill="#28211c">
      <text x="24" y="51" font-size="34" font-weight="600">${esc(city.name)}</text>
      <g transform="translate(134 0)" stroke="${colors[i]}">
        <path d="M0 80 L${line} V80 Z" fill="${colors[i]}" fill-opacity=".10" stroke="none"/>
        <path d="M0 80H275 M${cx} 0V80" stroke-opacity=".35" fill="none"/>
        <polyline points="${line}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
        <circle cx="${cx}" cy="${cy}" r="8" fill="${colors[i]}" stroke="#fbf7ef" stroke-width="2"/>
      </g>
      <text x="551" y="51" text-anchor="end" font-size="32" fill="${colors[i]}" font-weight="600">${city.months[month-1].meanC.toFixed(1)}°C</text>
      <text x="742" y="51" text-anchor="end" font-size="33">${monthlyReference(city.budget,'CNY')}</text>
    </g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 404" width="768" height="404" role="img" aria-labelledby="title desc" font-family="Inter, Arial, PingFang SC, Noto Sans CJK SC, sans-serif">
  <title id="title">${esc(edition.month)} · 三城旅居月历</title>
  <desc id="desc">从一月到十二月的历史月均温，纵轴统一为 10–35°C，圆点标出${month}月。金额按历史美元月参考换算。</desc>
  <rect width="768" height="404" fill="#fbf7ef" rx="18"/>
  <path d="M24 74H744 M24 180H744 M24 282H744" stroke="#dcd2c2"/>
  <g fill="#665748" font-size="30">
    <text x="24" y="49">城市</text><text x="271" y="49" text-anchor="middle">全年均温走势</text>
    <text x="551" y="49" text-anchor="end">${month} 月均温</text>
    <text x="742" y="49" text-anchor="end">月参考</text>
  </g>
  ${panels.join('\n  ')}
</svg>\n`;
}
