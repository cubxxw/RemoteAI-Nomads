// Prices are integer hundredths. A partly used shopping basket still costs the full amount.
export function kitchen({premium, setup, grocery, portions, outside, meals}) {
  const batches = Math.ceil(meals / portions);
  const cooking = premium + setup + batches * grocery;
  const bought = meals * outside;
  return {batches, spare:batches * portions - meals, cooking, bought, savings:bought - cooking};
}

export function cafe({weekdays, weekends, weekdaySpend, weekendSpend, fare, pass}) {
  const work = weekdays * (weekdaySpend + fare);
  const rest = weekends * (weekendSpend + fare);
  // Only replace weekdays. A weekend in the café is still in both budgets.
  const alternate = weekdays * pass + rest;
  return {work, rest, total:work + rest, alternate, savings:work + rest - alternate};
}

// Fixed offsets for the January 2027 examples, not the viewer's local time zone.
export const stops = {
  baku:{label:'巴库', offset:4}, shenzhen:{label:'深圳', offset:8},
  'abu-dhabi':{label:'阿布扎比', offset:4}, fethiye:{label:'费特希耶', offset:3},
};

export function arrival({city, land, exit, wait, ride, settle, meeting, tomorrow}) {
  const elapsed = exit + wait + ride + settle;
  const local = land + elapsed;
  const beijing = local + (8 - stops[city].offset) * 60;
  return {elapsed, local, beijing, margin:meeting + tomorrow * 1440 - beijing};
}

export function clock(minutes) {
  const days = Math.floor(minutes / 1440);
  const prefix = days === 0 ? '' : days === 1 ? '次日 ' : days+' 天后 ';
  const two = n=> String(n).padStart(2,'0');
  return prefix + two(Math.floor(minutes / 60) % 24) + ':' + two(minutes % 60);
}

const amount = value => (value / 100).toLocaleString('zh-CN',{maximumFractionDigits:2})+' 元';
const calculators = {
  kitchen(input) {
    const {batches,spare,cooking,bought,savings} = kitchen(input);
    return [savings===0?'两边一样贵':savings>0?'自己做省 '+amount(savings):'自己做多花 '+amount(-savings),
      '带厨房共 '+amount(cooking)+'，在外吃共 '+amount(bought)+'。按整份买 '+batches+' 次，还剩 '+spare+' 顿的食材。'];
  },
  cafe(input) {
    const {work,rest,total,alternate,savings} = cafe(input);
    return ['咖啡馆共 '+amount(total),'工作日 '+amount(work)+'，周末 '+amount(rest)+'。工作日改用工位共 '+amount(alternate)+'（含周末咖啡），'+(savings===0?'两种安排一样贵。':savings>0?'省 '+amount(savings)+'。':'多花 '+amount(-savings)+'。')];
  },
  arrival(input) {
    const {elapsed,local,beijing,margin} = arrival(input);
    return [margin<0?'会迟到 '+(-margin)+' 分钟':margin>0?'还剩 '+margin+' 分钟':'刚好赶上，没有余量',
      '从落地到能连线共 '+elapsed+' 分钟。'+stops[input.city].label+'时间 '+clock(local)+'，北京时间 '+clock(beijing)+'。'];
  },
};

export function updateCalculator(form) {
  const data = {};
  const output = form.querySelector('output');
  for (const field of form.querySelectorAll('input,select')) {
    if (!field.value || !field.validity.valid) {
      output.textContent = '请检查「'+field.labels[0].firstChild.textContent.trim()+'」，填完后会重新计算。';
      return;
    }
    if (field.name === 'city') data.city = field.value;
    else if (field.type === 'time') data[field.name] = field.valueAsNumber / 60000;
    else data[field.name] = Math.round(Number(field.value) * (field.hasAttribute('data-price') ? 100 : 1));
  }
  const [headline, detail] = calculators[form.dataset.tripMath](data);
  const strong = document.createElement('strong');
  strong.textContent = headline;
  output.replaceChildren(strong,detail);
}

if (typeof document !== 'undefined') {
  for (const form of document.querySelectorAll('[data-trip-math]')) {
    const update = ()=>updateCalculator(form);
    form.addEventListener('submit',event=>event.preventDefault());
    form.addEventListener('input',update);
    // Native reset restores default values after dispatching the reset event.
    form.addEventListener('reset',()=>setTimeout(update, 0));
    update();
    form.hidden = false;
  }
}
