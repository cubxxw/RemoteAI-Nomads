import issues from '../data/monthly-films.json' with {type:'json'};
import {esc, external} from './render.js';
import {publicURL} from './site-path.js';
import {SEASONAL_VIEW} from '../public/modules/ranking.js';

export const films = issues.map(issue => {
  const [year, month] = issue.id.split('-').map(Number);
  const path = '/films/' + issue.id + '/';
  const minutes = Math.floor(issue.duration / 60);
  return {...issue, month, path, label:year+' 年 '+month+' 月',
    length:minutes+':'+String(issue.duration%60).padStart(2,'0'),
    sources:'https://github.com/cubxxw/RemoteAI-Nomads/blob/main/'+issue.source};
});

export const filmForIssue = (id, issues=films) => issues.find(f=>f.id===id) || issues[0];
export const featuredFilm = filmForIssue(SEASONAL_VIEW.id);

function player(film, inline) {
  const {path, title} = film;
  // A closed dialog has no media URL, poster or track. Even speculative
  // preloading cannot start the MP4 before the reader opens it.
  return `<video controls playsinline preload="none" aria-label="${esc(title)}" width="1280" height="720"${inline?'':` poster="${path}poster.webp" src="${path}tour.mp4"`}>
    ${inline?'':`<track kind="captions" srclang="zh" label="中文" src="${path}zh.vtt">`}
    <a href="${path}tour.mp4">打开 MP4</a>
  </video>`;
}

export function filmTeaser() {
  const f = featuredFilm;
  const next = films.filter(issue=>issue.id>f.id).at(-1);
  return `<div class="film-strip">
    <a href="${f.path}" class="film-open" aria-label="播放${f.label}选城短片，${esc(f.title)}，${f.duration} 秒">
      <span class="film-still"><img loading="lazy" fetchpriority="low" width="240" height="135" src="${f.path}thumb.webp" alt=""></span>
      <span><small>${f.label}选城短片　·　${f.length}</small><strong>${esc(f.title)}</strong></span>
      <span class="film-question">${esc(f.question)}</span>
    </a>
    <a class="film-notes" href="${f.path}#chapters">分段看</a>
    ${next?`<a class="film-notes" href="${next.path}">${next.theme==='spring-festival'?'春节专题':'下期短片'}：${esc(next.title)}</a>`:''}
    <dialog class="film-dialog" aria-labelledby="film-title">
      <div><strong id="film-title">${esc(f.title)} · ${f.label}</strong><form method="dialog"><button type="submit" autofocus>关闭</button></form></div>
      ${player(f,true)}<span role="status"></span>
      <div><a href="${f.path}#chapters">按城市看 · 图文与来源</a><a href="${f.path}tour.mp4">直接打开 MP4</a></div>
    </dialog>
  </div>`;
}

export function filmPage(id, env) {
  const f = films.find(issue => issue.id === id);
  if (!f) return null;
  const {path, month, summary:description} = f;
  const title = f.label + ' · ' + f.title + '｜' + f.question;
  const image = publicURL(path+'poster.webp',env);
  const name = t => Math.floor(Math.round(t)/60)+':'+String(Math.round(t)%60).padStart(2,'0');
  const list=f.chapters.map(c=>`<section>
    <h2><a href="#film-player" data-chapter="${c.at}"><span>▶ ${name(c.at)}</span> ${esc(c.place)}</a></h2>
    <strong>${esc(c.headline)}　${Number.isFinite(c.cost)?'≈¥'+c.cost.toLocaleString('en-US')+'/月':'春节住房预算待询'}</strong>
    <p>${esc(c.description)}</p><p>${esc(c.work)}</p>
    <a href="/cities/${c.slug}/?month=${month}" data-fixed-month>读${esc(c.place.split(' · ').at(-1))}攻略 →</a>
  </section>`).join('');
  const budgetQuery=Number.isFinite(f.budget)?'&amp;budget='+f.budget+'&amp;budgetCurrency=CNY':'';
  const budgetLabel=Number.isFinite(f.budget)?'查看 '+month+' 月 ¥'+f.budget.toLocaleString('en-US')+' 内的城市':'查看 '+month+' 月城市，另询春节房价';
  const credits=f.credits.map(([label,by,license,url])=>
    `<li>${external(url,label)} · ${esc(by)} · ${external('https://creativecommons.org/licenses/'+license+'/','CC '+license.replace('/',' ').toUpperCase())}</li>`).join('');
  const archive=films.filter(issue=>issue.id!==id).map(issue=>`<a href="${issue.path}">${issue.label} · ${esc(issue.title)}</a>`).join('　');
  return {title,description,path,image,imageWidth:1440,imageHeight:810,indexable:true,ogType:'video.other',
    jsonld:{'@context':'https://schema.org','@type':'VideoObject',name:title,description,thumbnailUrl:image,
      contentUrl:publicURL(path+'tour.mp4',env),uploadDate:f.published,duration:'PT'+f.duration+'S',inLanguage:'zh-CN'},
    body:`<link rel="stylesheet" href="/film.css"><article class="film-page">
      <header><span>数字游民选城短片　/　${f.label}　·　${f.length}</span><h1>${esc(f.title)}</h1><p>${esc(description)}</p></header>
      <div id="film-player">${player(f,false)}</div>
      <nav aria-label="播放选项"><a href="#chapters">分段看</a><a href="${path}tour.mp4">打开 MP4</a><a href="${path}zh.vtt" download>中文字幕</a></nav>
      <div id="chapters">${list}</div>
      <p><a class="button" href="/?month=${month}${budgetQuery}">${budgetLabel}</a></p>
      <p>${esc(f.notes)} ${external(f.sources,'选城依据与逐项来源')}</p>
      <details id="credits"><summary>画面、配音与许可</summary><ul>${credits}</ul>
      <p>照片来自 Wikimedia Commons，已裁切排版。中文合成旁白，原创配乐。短片和封面按 ${external('https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0')} 共享，转载请保留作者和来源。</p></details>
      ${archive?`<p>更多月份　${archive}</p>`:''}
    </article><script type="module" src="/modules/film-ui.js"></script>`};
}
