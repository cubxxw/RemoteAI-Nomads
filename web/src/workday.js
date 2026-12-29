import {correction} from './stay-tools.js';
import {monthlyReference, RANKING_FX} from '../public/modules/budget-currency.js';
import {applyRankingContext,checkMeeting, desks, roomQuestion, timeLabel} from '../public/modules/workday.js';

export function workday(catalog) {
  const slots = Array.from({length:29}, (_, i) => 480 + i * 30);
  const options = slots.map(t=>`<option value="${t}"${t===1200?' selected':''}>${timeLabel(t)}</option>`).join('');
  const meetings = desks.map(desk=>checkMeeting(desk,1200,30));
  const rows = desks.map((desk,i)=>{
    const {local, fits, note} = meetings[i];
    const ref = monthlyReference(catalog.find(city=>city.slug===desk.slug)?.budget,'CNY');
    return `<li data-desk="${desk.slug}">
      <div><a data-desk-city href="/cities/${desk.slug}/#work"><strong>${desk.city} ↗</strong></a><small>月参考 ${ref}</small></div>
      <div><a href="${desk.url}" target="_blank" rel="noopener noreferrer">${desk.name} ↗</a><small>日票 ${desk.price}</small></div>
      <div><span data-local>${local}</span><small>开放 ${timeLabel(desk.open)}–${timeLabel(desk.close)}</small></div>
      <b data-fits="${fits}">${note}</b>
    </li>`;
  }).join('');
  return `<details class="workday">
    <summary><span data-call-title>北京 20:00 开会，哪些工位还开着？</span><span class="workday-action">查日票</span></summary>
    <div class="workday-body" id="workday">
      <div class="workday-fields" hidden>
        <label>北京时间<select id="call-start">${options}</select></label>
        <label>开多久<select id="call-duration">${[30,60,90,120].map(t=>`<option value="${t}">${t} 分钟</option>`).join('')}</select></label>
        <label class="desk-filter"><input type="checkbox" id="call-fits">只看能开完全程的日票</label>
      </div>
      <p>只比较清迈、岘港和槟城的 4 家工位，独立于下方排行。按普通工作日、已办入场计算，当地时间，电话亭需另问。</p>
      <div aria-live="polite" aria-atomic="true">
        <strong data-call-result>北京 20:00 开 30 分钟，${meetings.filter(r=>r.fits).length} 家的日票覆盖全程。</strong>
        <ul>${rows}</ul>
      </div>
      <p>2026-12-29 查阅门店网站，未到店实测。点店名查原文。各城历史月花费的房型和包含项不同，按 <a href="${RANKING_FX.source}">${RANKING_FX.date} ECB 汇率</a>换算，日票另列。</p>
      <section class="workday-question">
        <h3>打算在房间里开会？把这段发给房东</h3>
        <label hidden>目的地<select id="call-city"><option value="chiang-mai">清迈</option><option value="da-nang">岘港</option><option value="penang">槟城</option></select></label>
        <label hidden>语言<select id="call-language"><option value="en">English</option><option value="zh">中文</option></select></label>
        <p data-room-local>清迈当地 19:00–19:30。发送前填好入住和退房日期。</p>
        <blockquote lang="en">${roomQuestion('19:00–19:30')}</blockquote>
        <button type="button" data-copy-room hidden>复制英文询问</button>
        <span role="status" data-copy-status></span>
        <a href="/guides/room-wifi-video-meetings/">如何试房间网络 ↗</a>
      </section>
      <a href="/guides/rain-calendar/#work">还有 4 家工位，哪些条款得再问？ ↗</a>
    </div>
  </details><script type="module" src="/modules/workday-ui.js"></script>`;
}

// Preserve historical or conflicting instructions outside the four-way calculator.
const otherPasses = {
  'chiang-mai': [
    ['Yellow','319 泰铢 · 09:00–18:00，促销期限待问','https://www.yellowincubator.com/_files/ugd/978bc6_db8b9f05b8d644d8866717c913933269.pdf'],
    ['Alt_ChiangMai','价目页写到 21:00，常见问题写到 18:00。晚间先问店家','https://www.altcoliving.com/alt-chiangmai/work/','https://www.altcoliving.com/alt-chiangmai/faq/'],
  ],
  'da-nang': [
    ['Coworking Danang','280,000 越南盾 · 08:00–24:00，先问首次入场时间','https://coworkingdanang.com/'],
    ['Seaview','135,000 越南盾 · 前台领卡与自助说明不同，先问夜间入口','https://seaviewcoworkingdanang.com/packages/','https://seaviewcoworkingdanang.com/about/'],
  ],
};

export function cityDayPasses(slug,source) {
  const selected = desks.filter(d=>d.slug===slug);
  if (!selected.length) return '';
  const back=new URL('https://nomads.invalid/');
  back.searchParams.set('desk',slug);
  if (source) {
    const params=new URL(source).searchParams;
    const month=Number(params.get('month'));
    if (Number.isInteger(month) && month>=1 && month<=12) back.searchParams.set('month',String(month));
    applyRankingContext(back,{budget:params.get('budget'),budgetCurrency:params.get('budgetCurrency'),recommendedOnly:params.get('recommendedOnly')});
  }
  const city=selected[0].city;
  const rows = selected.map(d=>`<li><a href="${d.url}">${d.name} ↗</a> · ${d.price}
    <br>${timeLabel(d.open)}–${timeLabel(d.close)} <span data-desk-name="${d.name}" data-desk-hours="${d.open},${d.close}"></span>
    ${correction(city,d.name,`工作日日票 ${d.price}，${timeLabel(d.open)}–${timeLabel(d.close)}`,d.url,'2026-12-29')}</li>`).join('');
  const other = (otherPasses[slug] || []).map(([name, note, link, second])=>
    `<li><a href="${link}">${name} ↗</a> · ${note}${second ? ` · <a href="${second}">另一处说明 ↗</a>` : ''} ${correction(city,name,note,link,'2026-12-27')}</li>`).join('');
  return `<div id="day-passes" class="city-day-passes"><h4>工作日日票 · 当地时间</h4>
    <p>按上面的时段判断，假设已办入场。电话亭、节假日和临时休店另问。</p>
    <ul>${rows}</ul><small>2026-12-29 查阅门店网页，未到店实测。更新链接会打开 GitHub 草稿，请核对后自行提交。</small>
    <a data-workday-link href="/${back.search.replaceAll('&','&amp;')}#workday">比较三城日票 ↗</a>
    <details class="room-request" hidden>
      <summary>复制看房询问 · 中 / EN</summary>
      <label>语言 <select data-room-language><option value="en">English</option><option value="zh">中文</option></select></label>
      <p data-room-reminder></p>
      <blockquote></blockquote>
      <button type="button" data-copy-room hidden>复制询问</button>
      <span role="status" data-copy-status></span>
    </details>
    ${other ? `<h4>另两家 · 2026-12-27 查阅</h4><ul>${other}</ul>` : ''}
  </div>`;
}
