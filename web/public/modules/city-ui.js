import {initStayTools} from './stay-tools.js';
import {budgetSymbol} from './budget-currency.js';
import {applyRankingContext,exampleDate,linkedMeeting,meetingLink,meetingRange,roomQuestion,localRange,checkMeeting,onCopyRoom,timeLabel} from './workday.js';
import {TRAVELER_FIELDS,estimateTravelerBudget,budgetBalance} from './traveler-budget.js';
import {TRIP_MONTH_KEY,planMonth,readCityPlan,writeCityPlan,restoredValues,restoreQuote} from './trip-state.js';
export const numberOrNull = (value) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

export function planBudget({ rent, food, other, days }) {
  const length = Number(days), values = [rent, food, other].map(numberOrNull);
  if (!Number.isInteger(length) || length < 1 || length > 365 || values.some(value => value !== null && value < 0)) return { amount: null, error: true, missing: [] };
  const missing = ['房租', '餐费', '其他开销'].filter((_, i) => values[i] === null);
  if (values.every(value => value === null)) return { amount: null, error: false, missing };
  return { amount: Math.round(((values[0] || 0) + (values[2] || 0)) * length / 30 + (values[1] || 0) * length), error: false, missing };
}

export function formatAmount(amount, currency = 'USD') {
  if (numberOrNull(amount) === null) return '待补充';
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: currency === 'JPY' || Math.abs(Number(amount)) >= 100 ? 0 : 2 }).format(amount);
}

// Shanghai has no clock changes. The destination's IANA zone handles its own DST.
export function meetingTime(date, hour, timeZone) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(Number(hour)*2) || Number(hour) < 0 || Number(hour) > 23.5 || !timeZone) return null;
  const [year, month, day] = date.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.toISOString().slice(0, 10) !== date) return null;
  const instant = new Date(Date.UTC(year, month - 1, day, Math.floor(Number(hour)) - 8, Number(hour)%1*60));
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instant).map(p => [p.type, p.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
  } catch { return null; }
}

export function timeDifference(date, timeZone, hour = 12) {
  const local = meetingTime(date, hour, timeZone);
  if (!local) return '时差待补充';
  const difference = Math.round((Date.parse(`${local.date}T${local.time}:00Z`) - (Date.parse(date+'T00:00:00Z') + Number(hour)*3600000)) / 60000);
  if (!difference) return '与北京同一时间';
  const minutes = Math.abs(difference), hours = Math.floor(minutes / 60), rest = minutes % 60;
  const duration = [hours && `${hours} 小时`, rest && `${rest} 分钟`].filter(Boolean).join(' ');
  return `比北京${difference > 0 ? '快' : '慢'} ${duration}`;
}

export function monthValues(data, month) {
  const climate = data.climate.find(row => Number(row.month) === Number(month));
  const season = data.months.find(row => Number(row.month) === Number(month));
  return {
    month: Number(month), mean: numberOrNull(climate?.mean_c), rain: numberOrNull(climate?.rain_mm), high: numberOrNull(climate?.high_c),
    status: season?.suitability || 'unknown', note: season?.evidence_note || '',
  };
}

export const seasonLabel = (status,month) => ({ recommended: '旧资料推荐', caution: '留意季节' })[status] || (month ? month+' 月未标注' : '原资料未标注');
const climateText = (value, unit) => value === null ? '待补充' : `${Math.round(value)}${unit}`;

function initClimateChart(root, data, selectMonth) {
  const chart = root.querySelector('.city-weather-chart');
  const buttons = [...(chart?.querySelectorAll('[data-climate-month]') || [])];
  if (!buttons.length) return () => {};
  const tooltip = chart.querySelector('[role="tooltip"]');
  const hint = chart.querySelector('.city-climate-hint');
  let hovered = null, focused = null, dismissed = false;
  function hide() {
    tooltip.hidden = true;
    hint.hidden = false;
    chart.querySelectorAll('.is-preview').forEach(node => node.classList.remove('is-preview'));
    buttons.forEach(button => button.removeAttribute('aria-describedby'));
  }
  function preview(month) {
    if (!month || dismissed) { hide(); return; }
    const values = monthValues(data, month), button = buttons[month - 1];
    tooltip.querySelector('[data-climate-label]').textContent = `${month} 月`;
    tooltip.querySelector('[data-climate-temperature]').textContent = climateText(values.mean, '°C');
    tooltip.querySelector('[data-climate-rain]').textContent = climateText(values.rain, ' mm');
    chart.querySelectorAll('[data-chart-month]').forEach(node => node.classList.toggle('is-preview', Number(node.dataset.chartMonth) === month));
    buttons.forEach(node => node.removeAttribute('aria-describedby'));
    button.setAttribute('aria-describedby', tooltip.id);
    tooltip.hidden = false;
    hint.hidden = true;
  }
  buttons.forEach((button, index) => {
    const month = index + 1;
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      hovered = month; dismissed = false; preview(month);
    });
    button.addEventListener('focus', () => {
      focused = month; dismissed = false;
      buttons.forEach(node => { node.tabIndex = node === button ? 0 : -1; });
      preview(month);
    });
    button.addEventListener('blur', () => { focused = null; preview(hovered); });
    button.addEventListener('click', () => { selectMonth(month); dismissed = false; preview(month); });
    button.addEventListener('keydown', event => {
      const next = ({ArrowLeft:(index + 11) % 12, ArrowRight:(index + 1) % 12, Home:0, End:11})[event.key];
      if (next === undefined) return;
      event.preventDefault();
      hovered = null;
      buttons[next].focus();
    });
  });
  chart.addEventListener('pointerleave', () => { hovered = null; preview(focused); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { dismissed = true; hide(); }
  });
  document.addEventListener('pointerdown', event => {
    if (!chart.contains(event.target)) { hovered = focused = null; hide(); }
  });
  return month => {
    hovered = null; hide();
    buttons.forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.climateMonth) === month));
      button.tabIndex = Number(button.dataset.climateMonth) === (focused || month) ? 0 : -1;
    });
  };
}

export function cityPlanQuestion(plan) {
  const month = Number(plan.month), days = Number(plan.days);
  const currency = ['CNY', 'USD', 'JPY'].includes(plan.currency) ? plan.currency : '币种待确认';
  const amount = (value, unit) => {
    if (value === '' || value === null || value === undefined) return '未填写（尚未计入，不能当作 0）';
    const number = numberOrNull(value);
    return number === null || number < 0 ? '无效（需要确认）' : `${number} ${currency} / ${unit}`;
  };
  if(plan.expenses){
    return [
      `请检查我去${plan.city || '这座城市'}的这份日常开销计划有没有漏项。`,
      `出发月份：${Number.isInteger(month)&&month>=1&&month<=12?month+' 月':'待确认'}；停留：${Number.isInteger(days)&&days>=1&&days<=365?days+' 天':'待确认'}。`,
      '下面包含本城价格样本推算的参考值与我调整的规划金额，不是成交报价或最低预算：',
      ...plan.expenses.map(row=>`${row.label}：${amount(row.value,row.unit)}；${row.origin==='reference'?'价格样本推算的默认规划':row.origin==='edited'?'我调整的金额':'待补，尚未计入'}。`),
      '月支出按30天折算。往返交通、押金、保险及签证费尚未单独核对，请指出缺项，勿把已知小计当作完整旅行总预算。',
    ].join('\n');
  }
  return [
    `我想去${plan.city || '这座城市'}，请根据我在城市页当前填写的条件，帮我核对季节、预算和远程工作安排。`,
    `出发月份：${Number.isInteger(month) && month >= 1 && month <= 12 ? month + ' 月' : '未填写（需要确认）'}；停留天数：${Number.isInteger(days) && days >= 1 && days <= 365 ? days + ' 天' : '未填写或无效（需要确认）'}。`,
    '以下是我准备的预算，还不是确认的报价，也不代表最低生活费：',
    `月租：${amount(plan.rent, '月')}；餐费：${amount(plan.food, '天')}；其他开销：${amount(plan.other, '月')}。`,
    '月支出按30天分摊估算，短租报价还要另问。请按这些金额分析安排是否可行，也指出没填和需要确认的部分。',
  ].join('\n');
}

export function initCityPage(root = document.querySelector('#city-guide')) {
  if (!root || root.dataset.ready) return;
  const dataElement = root.querySelector('#city-guide-data');
  if (!dataElement) return;
  const data = JSON.parse(dataElement.textContent);
  root.dataset.ready = 'true';
  const monthSelect = root.querySelector('#city-month');
  const planStorage={getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)};
  const slug=data.slug||appPath(location.pathname).split('/')[2],storedPlan=readCityPlan(planStorage,slug);
  const lengthInput=root.querySelector('#meeting-duration');
  const linked=lengthInput && linkedMeeting(location.href,slug);
  const initialMeeting=linked||storedPlan?.meeting;
  // A linked schedule is a preview. Editing costs alone must not replace a saved call.
  let previewMeeting=Boolean(lengthInput && (linked || !initialMeeting?.date));
  let exampleDay=Boolean(lengthInput && !initialMeeting?.date);
  let refreshExample=()=>{};
  let copyGeneration=0;
  const feedback=root.querySelector('[data-meeting-feedback]');
  function invalidateCopy() {
    copyGeneration++;
    if(feedback)feedback.textContent='';
  }
  if (initialMeeting) {
    if (initialMeeting.date) root.querySelector('#meeting-date').value=initialMeeting.date;
    root.querySelector('#meeting-hour').value=String(initialMeeting.hour);
    if (lengthInput) lengthInput.value=String(initialMeeting.duration||30);
  }
  let savedMonth;try{savedMonth=localStorage.getItem(TRIP_MONTH_KEY);}catch{}
  monthSelect.value=String(planMonth(new URL(location.href),storedPlan?.month||savedMonth,monthSelect.value));
  const initialMonth=Number(monthSelect.value);
  let planDirty=Boolean(storedPlan) && !linked,persistPlan=()=>{};
  const updateChart = initClimateChart(root, data, month => {
    monthSelect.value = String(month);
    planDirty = true;
    updateMonth();
  });
  function updateMonth({writeURL=true}={}) {
    invalidateCopy();
    const values = monthValues(data, monthSelect.value);
    root.querySelector('[data-month-temperature]').textContent = climateText(values.mean, '°C');
    root.querySelector('[data-month-rain]').textContent = climateText(values.rain, ' mm');
    const rain=root.querySelector('[data-city-rain]');
    const sample=data.rainCounts?.[values.month-1];
    if (rain && sample) {
      const url=new URL(rain.href);
      url.searchParams.set('month',values.month);
      rain.href=url.href;
      rain.textContent=`${values.month} 月雨天 ${sample[0]}/${sample[1]} 天 · 看逐日记录 ↗`;
    }
    const status = root.querySelector('[data-month-status]');
    status.textContent = seasonLabel(values.status,values.month);
    status.dataset.status = values.status;
    root.querySelector('[data-month-note]').textContent = /继承|Notion/.test(values.note) ? '月份建议来自旧资料，选日期时也看看对应的气温和降雨。' : values.note || '这个月份暂无建议，可以参考气温和雨量。';
    root.querySelectorAll('[data-chart-month]').forEach(node => node.classList.toggle('is-current', Number(node.dataset.chartMonth) === values.month));
    updateChart(values.month);
    if (exampleDay) refreshExample(values.month);
    root.querySelector('[data-selected-month]').textContent = `${values.month} 月`;
    const back=root.querySelector('[data-workday-link]');
    if (back) {
      const home=new URL(back.href);
      home.searchParams.set('month',String(values.month));
      back.href=home.href;
    }
    if(writeURL){const url=new URL(location.href);url.searchParams.set('month',String(values.month));history.replaceState(null,'',url);}
    try{localStorage.setItem(TRIP_MONTH_KEY,String(values.month));}catch{}
    document.dispatchEvent(new CustomEvent('nomads:journey-month',{detail:values.month}));
    persistPlan();
  }
  monthSelect.addEventListener('change',()=>{planDirty=true;updateMonth();});
  const restoreMonth=()=>{monthSelect.value=String(planMonth(new URL(location.href),null,initialMonth));updateMonth({writeURL:false});};
  addEventListener('popstate',restoreMonth);
  addEventListener('pageshow',restoreMonth);
  root.querySelectorAll('[data-month-step]').forEach(button => button.addEventListener('click', () => {
    monthSelect.value = String((Number(monthSelect.value) - 1 + Number(button.dataset.monthStep) + 12) % 12 + 1);
    planDirty=true;
    updateMonth();
  }));
  const days = root.querySelector('#trip-days'), currency = root.querySelector('#trip-currency');
  root.querySelectorAll('[data-agent-open]').forEach(button => button.addEventListener('click', () => {
    button.dataset.agentQuestion = cityPlanQuestion({
      city: root.querySelector('.city-breadcrumbs [aria-current="page"]')?.textContent.trim(),
      month: monthSelect?.value, days: days?.value, currency: currency?.value,
      rent: root.querySelector('#budget-rent')?.value,
      food: root.querySelector('#budget-food')?.value,
      other: root.querySelector('#budget-other')?.value,
      expenses:Object.entries(TRAVELER_FIELDS).map(([key,field])=>({label:field.label,unit:field.unit,value:root.querySelector('#budget-'+key)?.value??'',origin:root.querySelector('#budget-'+key)?.dataset.origin||'missing'})),
    });
  }));
  if (days && currency) {
    const defaults=data.budget.defaults||{},keys=Object.keys(TRAVELER_FIELDS);
    const inputs=Object.fromEntries(keys.map(key=>[key,root.querySelector('#budget-'+key)]));
    // Keep canonical CNY values so switching currencies does not compound rounding.
    const restored=restoredValues(defaults,storedPlan,data.budget.rates);
    const values=Object.fromEntries(keys.map(key=>[key,restored[key].amount]));
    const quotes=Object.fromEntries(keys.map(key=>[key,restored[key].quote||null]));
    const cleared=Object.fromEntries(keys.map(key=>[key,restored[key].cleared===true]));
    const staleFx=new Set(keys.filter(key=>restored[key].fxStale));
    if(storedPlan){days.value=String(storedPlan.days);if(data.budget.rates[storedPlan.currency])currency.value=storedPlan.currency;}
    const rate=()=>data.budget.rates[currency.value]?.rate||1;
    let previousCurrency=currency.value;
    const ceilingInput=root.querySelector('#trip-ceiling'),ceilingRecord=storedPlan?.ceiling?restoreQuote(storedPlan.ceiling,data.budget.rates):null;
    let ceilingAmount=ceilingRecord?.amount??null,ceilingQuote=ceilingRecord?.quote??null;
    if(ceilingRecord?.fxStale)staleFx.add('ceiling');
    if(ceilingInput)ceilingInput.value=ceilingAmount===null?'':String(Number((ceilingAmount*rate()).toFixed(2)));
    const invalidInputs=()=>keys.filter(key=>inputs[key]&&!inputs[key].validity.valid);
    for(const key of keys)if(inputs[key]){inputs[key].value=values[key]===null?'':String(Number((values[key]*rate()).toFixed(2)));inputs[key].dataset.origin=restored[key].origin;}
    const output=root.querySelector('[data-trip-total]'),feedback=root.querySelector('[data-trip-feedback]');
    const adjustment=root.querySelector('#budget-adjustment');
    persistPlan=()=>{
      if(!planDirty)return;
      const status=root.querySelector('[data-plan-status]');
      const invalid=invalidInputs();
      if(estimateTravelerBudget(values,days.value,invalid).error||ceilingInput&&!ceilingInput.validity.valid){if(status)status.textContent='金额或天数尚未填写完整，修正后自动保存。';return;}
      const date=root.querySelector('#meeting-date'),hour=root.querySelector('#meeting-hour');
      if(!date.value||!date.validity.valid){if(status)status.textContent='会议日期尚未填写完整，修正后自动保存。';return;}
      const meeting=previewMeeting ? storedPlan?.meeting : {
        date:date.value,hour:Number(hour.value),...(lengthInput?{duration:Number(lengthInput.value)}:{})
      };
      const saved=writeCityPlan(planStorage,slug,{version:1,month:Number(monthSelect.value),days:Number(days.value),currency:currency.value,...(ceilingAmount!==null?{ceiling:{amount:ceilingAmount,...(ceilingQuote?{quote:ceilingQuote}:{})}}:{}),meeting,values:Object.fromEntries(keys.map(key=>[key,{amount:values[key],origin:inputs[key]?.dataset.origin||'missing',...(cleared[key]?{cleared:true}:{}),...(quotes[key]?{quote:quotes[key]}:{})}]))});
      if(status)status.textContent=staleFx.size?'部分外币暂沿用上次人民币换算，原币报价已保留，汇率待补。':saved?(previewMeeting?'报价和月份已保存。示例时段不会改动你原来的会议。':'报价、月份和会议安排已保存在本机，离开后可继续。'):'这次没能保存，请检查输入，或先记下报价。';
    };
    function openAdjustment(focusKey='rent') {
      if(adjustment){adjustment.open=true;adjustment.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
      inputs[focusKey]?.focus({preventScroll:true});
    }
    function updateBudget() {
      const invalidFields=invalidInputs();
      root.querySelectorAll('[data-input-currency]').forEach(node=>{node.textContent=currency.value;});
      const estimate=estimateTravelerBudget(values,days.value,invalidFields),display=estimate.amount===null?'—':formatAmount(estimate.amount*rate(),currency.value);
      const invalidDays=!Number.isInteger(Number(days.value))||Number(days.value)<1||Number(days.value)>365;
      days.setAttribute('aria-invalid',String(invalidDays));
      keys.forEach(key=>inputs[key]?.setAttribute('aria-invalid',String(values[key]!==null&&values[key]<0||!!inputs[key]?.validity.badInput||!!inputs[key]?.validity.stepMismatch)));
      if(output)output.textContent=display;
      if(feedback)feedback.textContent=estimate.error?(invalidFields.length?invalidFields.map(key=>TRAVELER_FIELDS[key].label).join('、')+'金额未输入完整或小数位不正确，请修正后计算。':'天数应为1–365，金额应不小于0。'):`${days.value}天${estimate.missing.length?' · 未计入'+estimate.missing.join('、'):' · 已计入上面五项'}`;
      root.querySelectorAll('[data-agent-open]').forEach(button=>{button.disabled=estimate.error;button.title=estimate.error?'先修正金额或停留天数，再检查预算':'用当前填写的金额，看看还漏了哪些开销';});
      root.querySelectorAll('[data-trip-length]').forEach(node=>{node.textContent=invalidDays?'—':days.value;});
      const total=root.querySelector('[data-overview-total]');if(total)total.textContent=display;
      const summary=root.querySelector('[data-overview-feedback]');if(summary)summary.textContent=estimate.error?'先修正停留天数或金额':estimate.amount===null?'填入开销后显示小计':`${days.value}天 · ${estimate.items.filter(row=>row.amount!==null).length}项已计入`;
      const missing=root.querySelector('[data-overview-missing]');if(missing)missing.textContent=(estimate.missing.length?'还没计入：'+estimate.missing.join('、')+'。':'已计入上面五项。')+'往返交通、押金和保险另算。如需签证，费用也要确认。';
      const capStatus=root.querySelector('#trip-ceiling-status');
      const invalidCap=ceilingInput&&!ceilingInput.validity.valid,balance=budgetBalance(ceilingAmount,estimate.amount);
      ceilingInput?.setAttribute('aria-invalid',String(invalidCap));
      if(capStatus){
        capStatus.dataset.over=String(balance.remaining!==null&&balance.remaining<0);
        capStatus.textContent=invalidCap?'上限需不小于0、最多十亿，保留两位小数。':ceilingAmount===null?'填好总预算，看看目前这些开销还剩多少余量。':balance.remaining===null?'先补充有效的开销，才能计算距上限的余额。':balance.remaining<0?'已知开销已超上限 '+formatAmount(-balance.remaining*rate(),currency.value)+'。':'距上限还余 '+formatAmount(balance.remaining*rate(),currency.value)+'，还要覆盖未计入项与往返交通等。';
      }
      const filled=keys.filter(key=>values[key]!==null).length,edited=keys.filter(key=>inputs[key]?.dataset.origin==='edited'&&values[key]!==null).length;
      const summaryLabel=adjustment?.querySelector('summary small');
      if(summaryLabel)summaryLabel.textContent=edited?`${filled}项已计入，其中${edited}项由你调整`:filled?`已带入${filled}项参考，其余可自行填写`:'没有适合自动填入的报价，可自行填写';
      const overviewCaption=root.querySelector('[data-plan-basis]');if(overviewCaption)overviewCaption.textContent=edited?'按你填的金额估算。哪些是参考价、哪些还没算入，都分别标明。':'已带入当地参考价，还没算进去的费用列在下方。';
      for(const key of keys){
        const row=root.querySelector(`[data-traveler-row="${key}"]`);if(!row)continue;
        const raw=values[key],invalidRow=invalidFields.includes(key)||raw!==null&&raw<0,known=raw!==null&&!invalidRow;
        const itemTotal=known&&!invalidDays?raw*(TRAVELER_FIELDS[key].unit==='天'?Number(days.value):Number(days.value)/30):null;
        const origin=inputs[key]?.dataset.origin||'missing';row.dataset.state=invalidRow?'invalid':known?origin:'missing';row.hidden=raw===null&&!invalidRow;
        row.querySelector('[data-traveler-amount]').textContent=invalidRow?'请修正':invalidDays?'—':known?formatAmount(itemTotal*rate(),currency.value):'待补';
        row.querySelector('[data-traveler-basis]').textContent=invalidRow?'金额未输入完整或格式不正确':known?(staleFx.has(key)?'汇率待补，暂沿用上次换算':origin==='reference'?defaults[key]?.basis||'默认参考':`你填写的每${TRAVELER_FIELDS[key].unit}金额`):'本城价格待补，可填写自己的预算';
        row.querySelector('[data-traveler-origin]').textContent=invalidRow?'尚不能计入':known?(origin==='reference'?'按价格样本估算':raw===0?'你设为0':'按你的金额估算'):'尚未计入';
      }
      root.querySelectorAll('[data-money-amount]').forEach(node=>{node.textContent=formatAmount(Number(node.dataset.moneyAmount)*rate(),currency.value);});
      const fx=root.querySelector('[data-fx-note]'),reference=data.budget.rates[currency.value];
      if(fx)fx.textContent=currency.value===data.budget.currency?'人民币展示，原币价格见来源':`换算日期 ${reference?.date||'未标明'} · 汇率仅供参考`;
      persistPlan();
    }
    days.addEventListener('input',()=>{planDirty=true;updateBudget();});
    for(const key of keys)inputs[key]?.addEventListener('input',()=>{
      planDirty=true;
      if(!inputs[key].validity.valid){updateBudget();return;}
      const parsed=numberOrNull(inputs[key].value);values[key]=parsed===null?null:parsed/rate();
      quotes[key]=parsed===null?null:{amount:parsed,currency:currency.value};cleared[key]=parsed===null;
      staleFx.delete(key);
      inputs[key].dataset.origin=parsed===null?'missing':'edited';updateBudget();
    });
    currency.addEventListener('change',()=>{
      planDirty=true;
      if(invalidInputs().length||ceilingInput&&!ceilingInput.validity.valid){currency.value=previousCurrency;updateBudget();return;}
      previousCurrency=currency.value;
      for(const key of keys)if(inputs[key])inputs[key].value=values[key]===null?'':String(Number((values[key]*rate()).toFixed(2)));
      if(ceilingInput)ceilingInput.value=ceilingAmount===null?'':String(Number((ceilingAmount*rate()).toFixed(2)));
      root.querySelectorAll('[data-input-currency]').forEach(node=>{node.textContent=currency.value;});updateBudget();
    });
    ceilingInput?.addEventListener('input',()=>{
      planDirty=true;
      if(ceilingInput.validity.valid){const parsed=numberOrNull(ceilingInput.value);ceilingAmount=parsed===null?null:parsed/rate();ceilingQuote=parsed===null?null:{amount:parsed,currency:currency.value};staleFx.delete('ceiling');}
      updateBudget();
    });
    root.querySelectorAll('[data-open-budget-adjustment]').forEach(button=>button.addEventListener('click',()=>openAdjustment()));
    root.querySelector('[data-reset-traveler]')?.addEventListener('click',()=>{
      planDirty=true;
      staleFx.clear();
      for(const key of keys){values[key]=defaults[key]?.amount??null;quotes[key]=null;cleared[key]=false;if(inputs[key]){inputs[key].value=values[key]===null?'':String(Number((values[key]*rate()).toFixed(2)));inputs[key].dataset.origin=values[key]===null?'missing':'reference';}}
      const chosen=root.querySelector('[data-budget-chosen]');if(chosen)chosen.textContent='已恢复本城参考值。待补项目仍保留为空。';updateBudget();
    });
    root.querySelectorAll('[data-budget-fill]').forEach(button=>button.addEventListener('click',()=>{
      planDirty=true;
      values.rent=Number(button.dataset.budgetFill);inputs.rent.value=String(Number((values.rent*rate()).toFixed(2)));inputs.rent.dataset.origin='edited';
      quotes.rent={amount:values.rent,currency:'CNY'};cleared.rent=false;
      staleFx.delete('rent');
      root.querySelector('[data-budget-chosen]').textContent=`已采用：${button.dataset.budgetLabel}`;openAdjustment();updateBudget();
    }));
    updateBudget();
  }
  const date = root.querySelector('#meeting-date'), hour = root.querySelector('#meeting-hour');
  if (date && hour) {
    const room=root.querySelector('.room-request');
    const language=room?.querySelector('[data-room-language]');
    if (room) {
      language.value=linked?.lang||'en';
      onCopyRoom(room.querySelector('[data-copy-room]'),room.querySelector('blockquote'),room.querySelector('[data-copy-status]'));
      language.addEventListener('change',()=>{updateMeeting();syncMeetingUrl();});
    }
    refreshExample=month=>{
      date.value=exampleDate(new Date(Date.now()+8*3600000).toISOString().slice(0,10),month);
      updateMeeting();
    };
    function updateMeeting() {
      const result = meetingTime(date.value, Number(hour.value), data.timeZone);
      const duration=Number(lengthInput?.value || 30);
      const display=result && (lengthInput?meetingRange(result.time,duration):result.time);
      root.querySelector('[data-meeting-time]').textContent = display || '待补充';
      root.querySelector('[data-meeting-date]').textContent = result ? `${result.date}${result.date !== date.value ? ' · 跨日' : ''}` : '请选择有效日期';
      root.querySelector('[data-time-difference]').textContent = timeDifference(date.value, data.timeZone, Number(hour.value));
      root.querySelector('[data-time-difference-date]').textContent = result && lengthInput
        ? `北京 ${timeLabel(Number(hour.value)*60)}，当地 ${display} · 查日票 ↘`
        : result ? `${date.value} · 换算会议时间` : '选择会议日期后换算';
      const local=result && localRange(result.time,duration);
      if (room) {
        room.hidden=!local;
        const question=room.querySelector('blockquote');
        question.lang=language.value;
        question.textContent=local ? roomQuestion(local,language.value) : '';
        room.querySelector('[data-room-reminder]').textContent=local ? `工作日当地 ${local}。请替换入住与退房日期。` : '';
        room.querySelector('[data-copy-room]').textContent=language.value==='zh'?'复制中文询问':'复制英文询问';
        room.querySelector('[data-copy-status]').textContent='';
      }
      const workday = root.querySelector('[data-workday-link]');
      if (workday) {
        const url = new URL(workday.href);
        const params=new URL(location.href).searchParams;
        applyRankingContext(url,{budget:params.get('budget'),budgetCurrency:params.get('budgetCurrency'),recommendedOnly:params.get('recommendedOnly')});
        url.searchParams.set('month',monthSelect.value);
        const minutes = Number(hour.value)*60;
        if (minutes>=480 && minutes<=1320) url.searchParams.set('call',String(minutes));
        else url.searchParams.delete('call');
        url.searchParams.set('callMinutes',String(duration));
        url.searchParams.set('roomLang',language.value);
        workday.textContent = url.searchParams.has('call')
          ? '用同一时段比较三城日票 ↗'
          : '三城比较仅支持北京 08:00–22:00 开会，打开晚八点示例 ↗';
        workday.href = url.href;
      }
      const weekday = result && new Date(result.date+'T00:00:00Z').getUTCDay();
      const brief=[];
      for (const label of root.querySelectorAll('[data-desk-hours]')) {
        const [open, close] = label.dataset.deskHours.split(',').map(Number);
        const [h,m] = (result?.time || '').split(':').map(Number);
        const outcome=checkMeeting({open,close,behind:0},h*60+m,duration);
        label.textContent = !result ? '' : weekday===0 || weekday===6 ? '周末另询' : outcome.note;
        brief.push(label.dataset.deskName+' '+label.textContent);
        label.dataset.covered=String(Boolean(result && weekday>0 && weekday<6 && outcome.fits));
      }
      invalidateCopy();
      if (feedback) {
        root.querySelector('[data-copy-meeting]').disabled=!result || !date.validity.valid;
      }
      const summary=root.querySelector('[data-pass-summary]');
      if (summary) summary.textContent=!result ? '' : weekday===0 || weekday===6 ? '周末开放时段请另询门店。' : brief.join('。')+'。';
      const hint=root.querySelector('[data-meeting-hint]');
      if (hint) hint.textContent=exampleDay ? '日期为示例，可改成实际会议日。' : '分享网址会带上会议日期和时段。';
    }
    function syncMeetingUrl() {
      if (!lengthInput || !date.value || !date.validity.valid) return;
      const url=meetingLink(location.href,slug,{date:exampleDay?null:date.value,hour:Number(hour.value),
        duration:Number(lengthInput.value),lang:language.value});
      history.replaceState(history.state,'',url);
    }
    const shareCall=root.querySelector('[data-copy-meeting]');
    if (shareCall) {
      shareCall.hidden=false;
      // The public search ceiling is optional. Never read amounts from the expense form.
      const optIn=root.querySelector('[data-share-ceiling]');
      const checkbox=optIn?.querySelector('input');
      const params=new URL(location.href).searchParams;
      const ceiling={budget:params.get('budget'),budgetCurrency:params.get('budgetCurrency')};
      const allowed=applyRankingContext(new URL(location.origin),ceiling).searchParams;
      if (checkbox) checkbox.checked=false;
      if (checkbox && allowed.has('budget')) {
        optIn.hidden=false;
        optIn.querySelector('span').textContent=budgetSymbol(allowed.get('budgetCurrency'))+Number(allowed.get('budget')).toLocaleString('en-US');
        checkbox.addEventListener('change',invalidateCopy);
        window.addEventListener('pageshow',()=>{ checkbox.checked=false;invalidateCopy(); });
      }
      shareCall.addEventListener('click',async()=>{
        const link=new URL(location.pathname,location.origin);
        link.searchParams.set('month',monthSelect.value);
        link.hash='work';
        if (checkbox?.checked && !optIn.hidden) applyRankingContext(link,ceiling);
        const href=meetingLink(link,slug,{date:exampleDay?null:date.value,hour:Number(hour.value),
          duration:Number(lengthInput.value),lang:language.value});
        invalidateCopy();
        const operation=copyGeneration;
        const confirmation=(exampleDay?'已复制月份和时段':'已复制日期和时段')+(link.searchParams.has('budget')?'，含月预算上限。':'，未含预算。');
        try{
          await navigator.clipboard.writeText(href);
          if (operation===copyGeneration) feedback.textContent=confirmation;
        }catch{
          if (operation===copyGeneration) feedback.textContent='请手动复制链接 '+href;
        }
      });
    }
    function chooseMeeting(event) {
      if (event.target===date) exampleDay=false;
      previewMeeting=false;
      planDirty=true;
      syncMeetingUrl();
      updateMeeting();
      persistPlan();
    }
    for(const input of [date,hour,lengthInput]) input?.addEventListener('change',chooseMeeting);
    updateMeeting();
  }
  root.querySelectorAll('[data-city-anchor]').forEach(anchor => anchor.addEventListener('click', () => {
    root.querySelectorAll('[data-city-anchor]').forEach(a => a.removeAttribute('aria-current'));
    anchor.setAttribute('aria-current', 'location');
  }));
  const sectionNav = root.querySelector('.city-section-nav');
  const sections = [...root.querySelectorAll('.city-section')];
  let scrollFrame = null;
  const updateSection = () => {
    scrollFrame = null;
    const threshold = sectionNav.getBoundingClientRect().bottom + 32;
    const active = sections.filter(section => section.getBoundingClientRect().top <= threshold).at(-1) || sections[0];
    root.querySelectorAll('[data-city-anchor]').forEach(anchor => {
      if (anchor.hash === '#' + active?.id) anchor.setAttribute('aria-current', 'location');
      else anchor.removeAttribute('aria-current');
    });
  };
  const scheduleSection = () => { if (scrollFrame === null) scrollFrame = requestAnimationFrame(updateSection); };
  addEventListener('scroll', scheduleSection, {passive:true});
  addEventListener('resize', scheduleSection);
  updateSection();
  updateMonth();
  initStayTools(root,data);
}

if (typeof document !== 'undefined') initCityPage();
import {appPath} from './site-path.js';
