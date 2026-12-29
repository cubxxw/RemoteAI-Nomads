import {esc} from './render.js';

// Deliberately accept only published fields. No current URL or user input in
// a GitHub draft, even if the reader has edited the budget or meeting date.
export function correction(city,name,oldValue,source,checked) {
  const draft=new URL('https://github.com/cubxxw/RemoteAI-Nomads/issues/new');
  draft.searchParams.set('title',`${city} · ${name} 信息更新`);
  draft.searchParams.set('body',[
    `${city} · ${name}`, `页面记录（${checked}）　${oldValue}`, `原文　${source}`, '',
    '我看到的变化和适用条件　','观察日期和当地时段　','可公开复核的来源　','',
    '公开提交前请删去姓名、房号、订单和私人联系方式。',
  ].join('\n'));
  return `<a class="quote-correction" href="${esc(draft.href)}" target="_blank" rel="noopener noreferrer" aria-label="反馈${esc(name)}的变化，打开 GitHub 草稿">更新这条 ↗</a>`;
}

export function arrivalPanel(city) {
  const example=city.slug==='chiang-mai';
  const source='https://www.baannoinornmuan.com/en/monthly-stay/';
  const unit=({TH:'THB',VN:'VND',MY:'MYR',JP:'JPY',ID:'IDR',PH:'PHP',US:'USD',IN:'INR',CN:'CNY'})[city.country_id] || '';
  return `<details class="stay-tool" id="arrival" data-unit="${unit}">
    <summary>入住当天要付多少？<small>把可退押金单列</small></summary>
    <p>按一份租约算首期付款。填房东的原币报价，不随上面的显示币种换算。确认免收才填 0。</p>
    ${example?`<p class="stay-source"><a href="${source}">Baannoi 标准房原价 ↗</a>　11 月至次年 2 月，每月 15,000 泰铢，另押一个月。水费每人每月 200 泰铢，电费每度 8 泰铢。2026-12-29 核读，跨季、清洁费和退押时间另问。${correction(city.name_zh,'Baannoi 标准房','月租 15,000 泰铢，押一个月，11 月至次年 2 月',source,'2026-12-29')}</p>
    <button type="button" data-arrival-example hidden>试算这间房的首月付款</button>`:''}
    <div data-arrival-form><p>入住先备首期租金、押金和当天杂费。算实际支出时，扣掉可退押金，再加这期另付的水电等费用。</p></div>
  </details>`;
}

export function deskPanel() {
  return `<details class="stay-tool" id="desk-check">
    <summary>在书桌旁试一场会<small>记录上传、丢包和噪声</small></summary>
    <p>选平时开会的时段，坐在实际座位上。先关窗，试通话，再从会议软件的网络统计里看上传和丢包。大堂的结果只代表大堂。</p>
    <div data-desk-form><p>记下当地日期、时间、座位、网络、上传速度（Mbps）、丢包率和听到的噪声。</p></div>
    <p><span data-desk-privacy hidden>记录留在当前页面，刷新会清空。复制后先核对内容，别附门牌、订单或人脸。</span><a href="/guides/room-wifi-video-meetings/">看完整试网方法 ↗</a></p>
  </details>`;
}
