import nextGuides from '../data/guide-next.json' with {type:'json'};
import {shareMarkup} from './share-markup.js';
import {articleBySlug} from './article-catalog.js';
import {articleCover, guideCityName} from './guide-covers.js';
import {esc} from './render.js';
import {relocatePublishedHTML, siteLocation} from './site-path.js';
import {sitePath} from '../public/modules/site-path.js';

const stayCheckSlug = 'malaysia-thirty-days-not-nights';

// Static, readable fallback for the single Malaysia 30-day return-date check.
// The browser module replaces [data-stay-check-app] with the interactive form;
// without JavaScript the heading, method and limits remain fully readable.
function stayCheckSection() {
  return `<section class="stay-check" id="stay-check" data-stay-check aria-labelledby="stay-check-title">
  <div class="stay-check-intro">
    <p class="stay-check-kicker">订票前的一次日期核对</p>
    <h2 id="stay-check-title">核对我的返程日</h2>
    <p>先按计划入境日、计划离境日和你自己确认的天数数一遍日期。这里只做当前页面里的日期算术，不保存记录、不上传，也不替你判断能否入境；具体期限以入境记录和马来西亚移民局确认为准，计算依据见<a href="#sources">来源与阅读范围</a>。</p>
  </div>
  <div data-stay-check-app>
    <div class="stay-check-fallback">
      <p><strong>从这里开始：</strong>填写计划入境日、计划离境日和你确认的天数。</p>
      <ol>
        <li><strong>只数天数：</strong>先得到包含入境日和离境日的日期跨度，不判断额度。</li>
        <li><strong>对照天数：</strong>先确认入离境日都计入、历史完整（单次核对明确不适用历史）和有效期用途；只有这些前提完整，才按你确认的单一上限或同一许可固定总额给出超出、余量、边界与简洁依据。</li>
        <li><strong>待核或不支持：</strong>条件没确认、滚动 90/180、不同辖区相加或仅申请延期时，不继续推算额度。</li>
      </ol>
      <p>本页只接受一个已用天数汇总数，不能替你检查既往记录是否重复或重叠；选择固定总额前，请先确认已去重。</p>
      <p>交互输入和本地 .ics 导出需要浏览器启用 JavaScript。没有脚本时，你仍可按“入境日和离境日都计入”逐日手算，并把复核记在自己的日历里。</p>
    </div>
  </div>
</section>`;
}

// Approved article HTML and its publication fingerprints stay untouched. The
// renderer adds sharing, city navigation, a same-origin stylesheet and —
// for standalone budget guides whose first screen has no photo — the reviewed
// public photo of the article's own city with its original attribution.
export function augmentGuideRuntime(body, article, env) {
  const {base} = siteLocation(env);
  body=body.replace(/<button\b([^>]*\bdata-copy-budget\b[^>]*)>/gi,(match,attributes)=>`<button${attributes} disabled aria-busy="true" aria-label="正在准备预算分享">`);
  const cover=articleCover(article);
  const sharing=shareMarkup({kind:'guide',title:article.title,summary:article.summary,photos:cover.kind==='city'?[{url:sitePath(cover.photo_url,base),credit:cover.photo_credit,source:cover.photo_source,label:cover.name_zh}]:[]},base);
  body=body.replace(/<\/head>/i,()=>sharing.head+`<script type="module" src="${sitePath('/guide-share.js',base)}"></script></head>`);
  body=body.replace(/(<main\b[^>]*>)/i,match=>match+sharing.toolbar);
  body = body.replace(/<\/head>/i, () => `<link rel="stylesheet" href="${sitePath('/guide-runtime.css', base)}"><script type="module" src="${sitePath('/guide-visuals.js', base)}"></script></head>`);
  if (article.slug === stayCheckSlug && !body.includes('data-stay-check')) {
    body = body.replace(/<\/head>/i, () => `<link rel="stylesheet" href="${sitePath('/stay-check.css', base)}"><script type="module" src="${sitePath('/modules/stay-check.js', base)}"></script></head>`);
    const section = stayCheckSection();
    const summaryEnd = '</section><div class="reader">';
    if (body.includes(summaryEnd)) body = body.replace(summaryEnd, () => `</section>${section}<div class="reader">`);
    else if (/<article\b/i.test(body)) body = body.replace(/<article\b/i, match => section + match);
    else body = body.replace(/(<main\b[^>]*>)/i, match => match + section);
  }
  if (article.kind === 'guide' && article.topic !== true) {
    const cover = articleCover(article);
    if (cover.kind === 'city') {
      const credit = /^https:\/\//.test(cover.photo_source)
        ? `<a href="${esc(cover.photo_source)}" target="_blank" rel="noopener noreferrer">${esc(cover.photo_credit)} ↗</a>`
        : `<span>${esc(cover.photo_credit)}</span>`;
      const figure = `<figure class="guide-runtime-cover"><img src="${sitePath(cover.photo_url, base)}" alt="${esc(cover.name_zh)}城市实景" width="960" height="641" loading="eager" fetchpriority="high" decoding="async" data-photo-label="${esc(cover.name_zh)}"><figcaption><span>${esc(cover.name_zh)}城市实景</span>${credit}</figcaption></figure>`;
      if (body.includes('<section class="answer-hero"')) body = body.replace('<section class="answer-hero"', () => figure + '<section class="answer-hero"');
      else body = body.replace(/(<main\b[^>]*>)/, match => match + figure);
    }
  }
  // Use reviewed relationships and current titles. A draft must never become
  // a public recommendation just because its slug appears in the reading list.
  const next = (nextGuides[article.slug] || []).map(articleBySlug).filter(Boolean);
  if (next.length) {
    const links = next.map(item => `<a href="${sitePath(item.path,base)}">${esc(item.title)}</a>`).join('');
    body = body.replace(/<\/main>/i, () => `<nav class="guide-next" aria-label="延伸阅读"><span>延伸阅读</span>${links}</nav></main>`);
  }
  if (article.citySlugs?.length) {
    const links = article.citySlugs.map(slug => `<a href="${sitePath('/cities/' + esc(slug) + '/', base)}">${esc(guideCityName(slug))}</a>`).join('');
    body = body.replace(/<\/main>/i, () => `<nav class="guide-runtime-cities" aria-label="本文城市资料"><span>查看城市资料</span>${links}</nav></main>`);
  }
  return body;
}

// Editorial artifacts are independent of the database and retain their own
// source dates. Only explicitly published catalog entries can reach this route.
export async function cityGuideResponse(request, env) {
  const url = new URL(request.url);
  const slug = url.pathname.match(/^\/guides\/([a-z0-9-]+)\/$/)?.[1];
  const article = slug && articleBySlug(slug);
  if (!article?.assetPath || article.status !== 'published') return null;
  if (!env.ASSETS) return new Response('文章暂时无法读取。', {status:503, headers:{'Cache-Control':'no-store'}});
  const asset = await env.ASSETS.fetch(new Request(new URL(article.assetPath, url)));
  if (!asset.ok) return new Response('文章暂时无法读取。', {status:503, headers:{'Cache-Control':'no-store'}});
  const indexable = env.PREVIEW === 'false' && !url.search;
  let body = relocatePublishedHTML(await asset.text(), 'https://roamorrow.com/nomads', env);
  body = body.replace(/<meta name="robots" content="[^"]*">/, `<meta name="robots" content="${indexable ? 'index,follow' : 'noindex,follow'}">`);
  body = augmentGuideRuntime(body, article, env);
  return new Response(request.method === 'HEAD' ? null : body, {headers:{
    'Content-Type':'text/html; charset=utf-8',
    'Cache-Control': indexable ? 'public, max-age=0, s-maxage=300' : 'no-store',
    'X-Robots-Tag': indexable ? 'index, follow' : 'noindex, follow',
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    'Strict-Transport-Security':'max-age=15552000',
    // Leaflet positions its own tiles and controls using style attributes.
    // Executable inline JavaScript remains disallowed.
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  }});
}
