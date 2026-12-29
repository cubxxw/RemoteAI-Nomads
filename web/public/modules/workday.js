// Opening hours for an ordinary Mon–Fri day pass, in local minutes.
// Sources and scope: research/2026-12-29-workday.md.
export const desks = [
  {city:'清迈', slug:'chiang-mai', behind:60, name:'RealSpace', price:'300 泰铢', open:540, close:1440, url:'https://realspacecm.com/day-pass'},
  {city:'岘港', slug:'da-nang', behind:60, name:'Enosta 一号店', price:'110,000 越南盾', open:480, close:1110, url:'https://enostaspace.com/co-working'},
  {city:'岘港', slug:'da-nang', behind:60, name:'Space A', price:'250,000 越南盾', open:480, close:1200, url:'https://spacea-danang.com/pricing/'},
  {city:'槟城', slug:'penang', behind:0, name:'Settlements', price:'30 林吉特', open:540, close:1020, url:'https://settlements.work/coworking/'},
];

const two = n => String(n).padStart(2,'0');
export const timeLabel = minutes => two(Math.floor(minutes/60))+':'+two(minutes%60);

export function checkMeeting(desk, beijing, duration) {
  const start = beijing - desk.behind, end = start + duration;
  const local = timeLabel(start)+'–'+timeLabel(end);
  if (start < desk.open) return {local, fits:false, note:'开会时还没开门'};
  if (start >= desk.close) return {local, fits:false, note:'开会时已关门'};
  if (end > desk.close) return {local, fits:false, note:'散会前 '+(end-desk.close)+' 分钟关门'};
  const spare = desk.close - end;
  const hours = Math.floor(spare / 60);
  const minutes = spare % 60;
  const left = (hours ? hours+' 小时' : '') + (minutes ? ' '+minutes+' 分钟' : '');
  return {local, fits:true, note:spare ? '散会后还剩 '+left.trim() : '散会即关门，不能超时'};
}

export function roomQuestion(local, lang='en') {
  if (lang==='zh') return `你好，我一个人从 [入住日] 住到 [退房日]，工作日当地时间 ${local} 要开视频会。能在这个时段发一段从实际房间书桌拍的关窗视频，附上上传速度和丢包率吗？下午西晒到几点，空调会直吹桌子吗？含杂费的房租多少，水电单价怎么算？押金有收据吗，何时退还，取消怎么扣款？`;
  return `Hi! I’m staying solo from [check-in] to [check-out]. I have video calls on weekdays from ${local} local time. Could you record a short video from the actual desk with the window closed at that time and share the Wi-Fi upload speed and packet loss? Does afternoon sun hit the screen or the AC blow onto the desk? What’s the total rent with fees, and what are the water and electricity rates? Do you give a deposit receipt? When is it refunded, and what’s the cancellation policy?`;
}

// A city can link to its desk without resetting the visitor's ranking filters.
export function workdayLink(url) {
  const ranking = new URL(url);
  const desk = ranking.searchParams.get('desk');
  const call = ranking.searchParams.get('call');
  const extras = {callMinutes:['60','90','120'],roomLang:['zh'],fitsOnly:['1']};
  const original = new URLSearchParams(ranking.search);
  for (const key of ['desk','call',...Object.keys(extras)]) ranking.searchParams.delete(key);
  const params = new URLSearchParams();
  if (desks.some(d=>d.slug===desk)) {
    params.set('desk',desk);
    if (Number(call)>=480 && Number(call)<=1320 && Number(call)%30===0) params.set('call',String(Number(call)));
    for (const [key,choices] of Object.entries(extras)) {
      if (choices.includes(original.get(key))) params.set(key,original.get(key));
    }
  }
  return {ranking,params};
}

export function linkedMeeting(url, slug) {
  if (!url) return null;
  const params=new URL(url).searchParams;
  const call=params.get('call');
  if (!desks.some(d=>d.slug===slug) || params.get('desk')!==slug ||
      !/^\d{1,4}$/.test(call) || Number(call)>1410 || Number(call)%30) return null;
  const date=params.get('callDate'),instant=new Date(date+'T00:00:00Z');
  const dated=/^20\d{2}-\d{2}-\d{2}$/.test(date) && Number.isFinite(+instant) && instant.toISOString().slice(0,10)===date;
  const duration=Number(params.get('callMinutes'));
  return {hour:Number(call)/60, duration:[30,60,90,120].includes(duration)?duration:30,
    lang:params.get('roomLang')==='zh'?'zh':'en', ...(dated?{date}:{})};
}

export function meetingLink(href,slug,{date,hour,duration,lang}) {
  const url=new URL(href);
  url.searchParams.set('desk',slug);
  url.searchParams.set('call',String(hour*60));
  url.searchParams.set('callMinutes',String(duration));
  url.searchParams.set('roomLang',lang);
  if (date) url.searchParams.set('callDate',date);
  else url.searchParams.delete('callDate');
  return url.href;
}

export function localRange(time, duration) {
  const [h,m]=time.split(':').map(Number);
  const end=h*60+m+duration;
  return end>1440 ? null : time+'–'+timeLabel(end);
}

export function meetingRange(time,duration) {
  const range=localRange(time,duration);
  if (range) return range;
  const [h,m]=time.split(':').map(Number);
  return time+'–次日 '+timeLabel(h*60+m+duration-1440);
}

// Forward only explicit, public ranking choices. Meeting shares use a clean city path.
export function applyRankingContext(url,{budget,budgetCurrency,recommendedOnly}) {
  if (recommendedOnly==='1') url.searchParams.set('recommendedOnly','1');
  else url.searchParams.delete('recommendedOnly');
  url.searchParams.delete('budget');
  url.searchParams.delete('budgetCurrency');
  const amount=Number(budget);
  if (amount>=0.01 && amount<=10000000) {
    url.searchParams.set('budget',String(Math.round(amount*100)/100));
    url.searchParams.set('budgetCurrency',budgetCurrency==='CNY'?'CNY':'USD');
  }
  return url;
}

export function onCopyRoom(button, question, status) {
  button.hidden=false;
  button.addEventListener('click',async ()=>{
    const text=question.textContent;
    try {
      await navigator.clipboard.writeText(text);
      if (text===question.textContent) status.textContent='已复制，记得替换日期。';
    } catch {
      if (text!==question.textContent) return;
      getSelection()?.selectAllChildren(question);
      status.textContent='请手动复制上方文字。';
    }
  });
}

// Choose a workday in the requested month for the day-pass example.
// Avoid assuming that a particular holiday is open.
export function exampleDate(today,month) {
  const current=new Date(today+'T00:00:00Z');
  const now=current.getUTCMonth()+1;
  const day=month===now?current:new Date(Date.UTC(current.getUTCFullYear()+Number(month<now),month-1,4));
  while ([0,6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate()+1);
  // A month ending on the weekend still needs an example in that month.
  if (day.getUTCMonth()+1 !== month) day.setUTCDate(day.getUTCDate()-3);
  return day.toISOString().slice(0,10);
}
