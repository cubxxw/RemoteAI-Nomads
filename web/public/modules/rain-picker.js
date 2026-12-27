import {readPair, readings} from './rain-calendar.js';

function start(board) {
  const cities = JSON.parse(document.getElementById('guide-config').textContent).calendar;
  const selects = Array.from(board.querySelectorAll('select'));
  const controls = board.querySelector('[data-controls]');
  const buttons = Array.from(controls.querySelectorAll('button'));
  const output = board.querySelector('[data-readings]');
  function draw(state) {
    for (const select of selects) {
      select.value = state[select.name];
      for(const option of select.options) option.disabled = option.value===state[select.name==='a'?'b':'a'];
    }
    for (const button of buttons) button.setAttribute('aria-pressed',String(state[button.name]===Number(button.value)));
    output.innerHTML = readings(cities,state);
  }
  function apply(params) {
    const state = readPair(cities,params);
    const url = new URL(location.href);
    url.search = new URLSearchParams(state);
    url.hash = 'calendar';
    if(url.href!==location.href) history.pushState(null,'',url);
    draw(state);
  }
  function change(e) {
    const params = new URLSearchParams(location.search);
    params.set(e.currentTarget.name,e.currentTarget.value);
    apply(params);
  }
  for(const button of buttons) button.addEventListener('click',change);
  for(const select of selects) select.addEventListener('change',change);
  for(const link of document.querySelectorAll('[data-pair]')) link.addEventListener('click',e=>{
    if(e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)return;
    e.preventDefault();
    apply(link.search);
    board.focus({preventScroll:true});
    board.scrollIntoView({block:'start'});
  });
  const load = ()=>draw(readPair(cities,location.search));
  window.addEventListener('popstate',load);
  load();
  controls.hidden = false;
}

if(typeof document !== 'undefined') {
  const board = document.querySelector('[data-calendar]');
  if(board) start(board);
}
