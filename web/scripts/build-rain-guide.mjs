// Regenerate the data-dependent fragments only. Publication fingerprints
// remain a separate editorial review step in content/city-guides/publication.json.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import cities from '../data/rain-calendar.json' with {type:'json'};
import {articleBySlug} from '../src/article-catalog.js';
import {firstPair, readings, summarize} from '../public/modules/rain-calendar.js';

const entry=articleBySlug('rain-calendar');
const source=new URL('../content/city-guides/rain-calendar.html',import.meta.url);
const figure=new URL('../../docs/images/rain-calendar.svg',import.meta.url);
const site='https://roamorrow.com/nomads';
const url=site+entry.path;
const image=site+'/assets/og-rain-calendar.png';
const safe=value=>JSON.stringify(value).replace(/</g,'\\u003c');
const jsonld={'@context':'https://schema.org','@graph':[
  {'@type':'Article',headline:entry.title,description:entry.summary,mainEntityOfPage:url,image,
    datePublished:'2026-12-27',dateModified:entry.updatedAt,inLanguage:'zh-CN',author:{'@type':'Organization',name:'Roamorrow',url:site+'/'}},
  {'@type':'BreadcrumbList',itemListElement:['城市排行','出发指南',entry.title].map((name,i)=>({
    '@type':'ListItem',position:i+1,name,item:[site+'/',site+'/guides/',url][i]
  }))}
]};
const meta=`<title>清迈和岘港一月下雨多吗？16 城逐日降水对比 · Roamorrow</title>
<meta name="description" content="${entry.summary}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${entry.title}">
<meta property="og:description" content="${entry.summary}">
<meta property="og:image" content="${image}">
<meta property="og:image:alt" content="清迈和岘港三个一月的逐日降水估算">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${safe(jsonld)}</script>`;

const choose = key=>`<select aria-label="${key==='a'?'第一':'第二'}座城市" name="${key}">${Object.entries(cities).map(([slug,city])=>`<option value="${slug}"${firstPair[key]===slug?' selected':''}>${city.name}</option>`).join('')}</select>`;
const calendar = `<div data-controls hidden>
  <div class="rain-controls">
    <div class="rain-pair">${choose('a')}<span>与</span>${choose('b')}</div>
    <div class="rain-threshold" role="group" aria-label="日降水门槛"><span>日降水</span>
      <button type="button" name="mm" value="1">≥ 1 mm</button><button type="button" name="mm" value="10">≥ 10 mm</button>
    </div>
  </div>
  <div class="rain-months" role="group" aria-label="选择月份">${Array.from({length:12},(_,i)=>`<button type="button" name="month" value="${i+1}">${i+1} 月</button>`).join('')}</div>
</div>
<div data-readings>${readings(cities,firstPair,'/nomads')}</div>`;
const reversal=[1,8].map(month=>{
  const bars=['phuket','ubud'].map(slug=>{
    const city=cities[slug],row=summarize(city,month);
    return `<span>${city.name}<i><b style="width:${(100*row.total/row.size).toFixed(2)}%"></b></i>${row.total} 天</span>`;
  }).join('');
  return `<a data-pair href="/nomads/guides/rain-calendar/?a=phuket&amp;b=ubud&amp;month=${month}#calendar"><strong>${month} 月 ↗</strong>${bars}</a>`;
}).join('');
const sources=`<p class="queries">${Object.values(cities).map(city=>`<a href="${city.source.replaceAll('&','&amp;')}">${city.name}</a>`).join('')}<a href="https://creativecommons.org/licenses/by/4.0/">数据许可</a></p>`;
const raw=await readFile(source,'utf8');
const references=Array.from(raw.matchAll(/<a href="(https:[^"]+)">([^<]+)<\/a>/g))
 .filter(([,href])=>!href.includes('archive-api.')&&!href.includes('creativecommons.org'));
const config={kind:'topic',checkedOn:entry.updatedAt,sources:Object.fromEntries(references.map(([,url,title],i)=>['s'+i,{title,url}]))};
const data=`<script type="application/json" id="guide-config">${safe({config,calendar:cities})}</script>`;
let result=raw;
for (const [key,part] of Object.entries({meta,calendar,reversal:`<div class="reversal">${reversal}</div>`,sources,data})) {
  const start='<!-- '+key+':start -->', end='<!-- '+key+':end -->';
  assert.ok(result.indexOf(start)>=0 && result.indexOf(end)>result.indexOf(start));
  result=result.slice(0,result.indexOf(start))+start+'\n'+part+'\n'+result.slice(result.indexOf(end));
}
assert.equal(result.match(/<h1>(.*?)<\/h1>/)[1].replaceAll('<wbr>',''),entry.title);
assert.deepEqual(entry.citySlugs,Object.keys(cities));
for(const [file,content] of [[source,result],[figure,chart()]]){
  if(process.argv.includes('--check')) assert.ok(await readFile(file,'utf8')===content,'Regenerate '+file.pathname);
  else await writeFile(file,content);
}

function chart(){
  const rows=[firstPair.a,firstPair.b].map(slug=>summarize(cities[slug],1));
  const stacks=rows.map((row,i)=>{
    const city=cities[i?firstPair.b:firstPair.a];
    const lines=row.days.map((year,y)=>{
      const cells=Array.from(year,(band,d)=>`<rect x="${d*14}" width="11" height="21" rx="2" fill="${['#3d625d','#89dfc8','#ffd18a'][band]}"/>`).join('');
      return `<g transform="translate(160 ${y*25})">${cells}</g>`;
    }).join('\n');
    return `<g transform="translate(0 ${141+i*104})">
      <text x="28" y="32" font-size="36" font-weight="600">${city.name}</text>
      <text x="28" y="70" font-size="30" fill="#bbe1d3">${row.mean.toFixed(1)}°C</text>
      ${lines}
      <text x="738" y="54" text-anchor="end" font-size="52" font-weight="600">${row.total}<tspan font-size="32"> 天</tspan></text>
    </g>`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 400" width="768" height="400" role="img" aria-labelledby="title desc" font-family="Arial,PingFang SC,Microsoft YaHei,sans-serif" fill="#fff9ea">
  <title id="title">一月都约 22°C，清迈和岘港差了多少雨？</title>
  <desc id="desc">清迈 2 天、岘港 56 天日降水达到 1 毫米。三行依次为 2023 至 2025 年的一月，每格一天。Open-Meteo / ECMWF ERA5，UTC 日网格估算。</desc>
  <rect width="768" height="400" rx="20" fill="#143935"/>
  <text x="28" y="49" font-size="30" fill="#bbe1d3">一月选城　/　2023 – 2025</text>
  <text x="738" y="49" text-anchor="end" font-size="30" fill="#bbe1d3">每城 93 天</text>
  <text x="26" y="106" font-size="42" font-weight="600">同样约 22°C，雨天相差 ${rows[1].total-rows[0].total} 天</text>
  ${stacks}
  <path d="M28 231H740M28 341H740" stroke="#557870"/>
  <g font-size="30" transform="translate(28 357)">
    <rect width="24" height="24" rx="4" fill="#3d625d"/><text x="35" y="23">不足 1 mm</text>
    <rect x="224" width="24" height="24" rx="4" fill="#89dfc8"/><text x="259" y="23">1 至不足 10 mm</text>
    <rect x="532" width="24" height="24" rx="4" fill="#ffd18a"/><text x="567" y="23">≥ 10 mm</text>
  </g>
</svg>\n`;
}
