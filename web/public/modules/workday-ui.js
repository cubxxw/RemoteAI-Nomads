import {checkMeeting, desks, roomQuestion, timeLabel, workdayLink} from './workday.js';

const panel = document.querySelector('.workday');
const start = panel.querySelector('#call-start');
const duration = panel.querySelector('#call-duration');
const city = panel.querySelector('#call-city');
const language = panel.querySelector('#call-language');
const fitsOnly = panel.querySelector('#call-fits');
const question = panel.querySelector('blockquote');
const copy = panel.querySelector('[data-copy-room]');
const status = panel.querySelector('[data-copy-status]');

// Browsers do not consistently reopen a closed <details> on fragment reload.
function revealWorkday() {
  if (location.hash==='#workday') panel.open=true;
}
revealWorkday();
window.addEventListener('hashchange',revealWorkday);
const {params} = workdayLink(location.href);
if (params.has('desk')) city.value = params.get('desk');
if (params.has('call')) start.value = params.get('call');

function update() {
  const results = desks.map(desk=>checkMeeting(desk, Number(start.value), Number(duration.value)));
  panel.querySelectorAll('[data-desk]').forEach((row, i)=>{
    const {local, fits, note} = results[i];
    row.querySelector('[data-local]').textContent = local;
    row.hidden = fitsOnly.checked && !fits;
    const outcome = row.querySelector('[data-fits]');
    outcome.dataset.fits = String(fits);
    outcome.textContent = note;
  });
  panel.querySelector('[data-call-title]').textContent =
    `北京 ${timeLabel(Number(start.value))} 开会，哪些工位还开着？`;
  const count = results.filter(r=>r.fits).length;
  panel.querySelector('[data-call-result]').textContent =
    `北京 ${timeLabel(Number(start.value))} 开 ${duration.value} 分钟，${count ? count+' 家的日票覆盖全程。' : '这 4 家的日票都不够用。'}`;
  const index = desks.findIndex(desk=>desk.slug===city.value);
  const local = results[index].local;
  panel.querySelector('[data-room-local]').textContent =
    `${desks[index].city}当地 ${local}。发送前填好入住和退房日期。`;
  question.lang = language.value;
  question.textContent = roomQuestion(local,language.value);
  copy.textContent = language.value==='zh' ? '复制中文询问' : '复制英文询问';
  status.textContent = '';
}

panel.querySelector('.workday-fields').hidden = city.parentElement.hidden = language.parentElement.hidden = copy.hidden = false;
panel.addEventListener('change', event=>{
  update();
  if (location.hash==='#workday' && (event.target===city || event.target===start)) {
    const url = new URL(location.href);
    url.searchParams.set('desk',city.value);
    url.searchParams.set('call',start.value);
    history.replaceState(history.state,'',url);
  }
});
copy.addEventListener('click', async ()=>{
  const text = question.textContent;
  try {
    await navigator.clipboard.writeText(text);
    if (text === question.textContent) status.textContent = '已复制，记得替换日期。';
  } catch {
    const selection = getSelection();
    selection?.selectAllChildren(question);
    status.textContent = '请手动复制上方文字。';
  }
});
update();
