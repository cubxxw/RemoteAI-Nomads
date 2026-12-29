const amounts={rent:'首期房租',deposit:'可退押金',fee:'入住杂费',bills:'另付水电等'};
const missing=value=>value===undefined || value===null || value==='';
const valid=value=>/^\d{1,10}(?:\.\d{1,2})?$/.test(String(value)) && Number(value)<=1e9;

export function arrivalCash(values) {
  const fields=Object.keys(amounts);
  const absent=fields.filter(key=>missing(values[key]));
  const invalid=fields.some(key=>!missing(values[key])&&!valid(values[key]));
  const sum=keys=>invalid||keys.some(key=>absent.includes(key))?null:
    keys.reduce((cents,key)=>cents+Math.round(Number(values[key])*100),0)/100;
  return {
    due:sum(['rent','deposit','fee']),
    cost:sum(['rent','fee','bills']),
    missing:absent.map(key=>amounts[key]),invalid,
  };
}

export function deskRecord(city,values) {
  const {date,time,spot,network,upload,loss,noise,air}=values;
  if ((!missing(upload)&&!valid(upload)) || (!missing(loss)&&(!valid(loss)||Number(loss)>100))) return null;
  const measured=(value,unit)=>missing(value)?'未测':value+unit;
  return [`${city} · 当地 ${date||'日期待填'} ${time||'时间待填'}`,
    `${spot||'位置待填'} · ${network||'网络待填'}`,
    `上传 ${measured(upload,' Mbps')}，丢包 ${measured(loss,'%')}`,
    `关窗后${noise||'噪声未测'}，${air||'空调未测'}。只代表这次测试。`].join('\n');
}

const input=(name,label,attrs)=>`<label>${label}<input autocomplete="off" data-field="${name}" ${attrs}></label>`;
const select=(name,label,list)=>`<label>${label}<select data-field="${name}"><option value="">未记录</option>${list.map(item=>`<option>${item}</option>`).join('')}</select></label>`;
const numberInput='type="number" min="0" max="1000000000" step="0.01" inputmode="decimal" placeholder="待确认"';
const read=fields=>Object.fromEntries(fields.map(node=>[node.dataset.field,node.value]));

function initArrival(panel) {
  const form=panel.querySelector('[data-arrival-form]');
  form.innerHTML=`    <div class="stay-sums" aria-live="polite">
      <div>入住当天要付<strong data-due></strong></div>
      <div>首期支出，不含押金<strong data-cost></strong></div>
    </div>
    <p data-gap></p>
    <div class="stay-fields">
    ${input('unit','报价币种','type="text" maxlength="12" placeholder="例如 THB"')}
    ${Object.entries(amounts).map(([key,label])=>input(key,label,numberInput)).join('')}
    </div>
    <p>入住杂费只填当天付且不退的部分。另付水电等填这期晚些时候再付的钱。</p>
    <button type="button" data-clear>清空报价</button>`;
  const fields=Array.from(form.querySelectorAll('[data-field]'));
  const [unit,rent,deposit]=fields;
  const example=panel.querySelector('[data-arrival-example]');
  if(example)example.hidden=false;
  const update=()=>{
    const values=read(fields),result=arrivalCash(values);
    const bad=result.invalid||fields.some(field=>!field.validity.valid);
    const currency=unit.value.trim();
    const format=value=>bad?'请检查金额':!currency?'请填币种':value===null?'待确认':
      value.toLocaleString('zh-CN',{maximumFractionDigits:2})+' '+currency;
    form.querySelector('[data-due]').textContent=format(result.due);
    form.querySelector('[data-cost]').textContent=format(result.cost);
    const known=Math.round(Number(values.rent)*100)+Math.round(Number(values.deposit)*100);
    const subtotal=currency&&!missing(values.rent)&&!missing(values.deposit)&&missing(values.fee)?
      `房租与押金合计 ${format(known/100)}。`:'';
    form.querySelector('[data-gap]').textContent=bad?'请填写 0 至 10 亿之间的金额，最多两位小数。':
      subtotal+(result.missing.length?'还要问清'+result.missing.join('、')+'。':'')+'核对退押日期和扣款条件。报价只留在本页。';
    if(example) example.disabled=fields.slice(1).some(field=>field.value!==''||!field.validity.valid);
  };
  form.addEventListener('input',update);
  form.querySelector('[data-clear]').addEventListener('click',()=>{
    fields.forEach(field=>field.value='');
    unit.value=panel.dataset.unit;
    update();
  });
  example?.addEventListener('click',()=>{
    unit.value='THB';
    rent.value=deposit.value='15000';
    update();
  });
  unit.value=panel.dataset.unit;
  update();
}

function initDesk(panel,city) {
  const form=panel.querySelector('[data-desk-form]');
  panel.querySelector('[data-desk-privacy]').hidden=false;
  form.innerHTML=`<div class="stay-fields">
    ${input('date','实测日期','type="date" required')}
    ${input('time','当地时间','type="time" required')}
    ${select('spot','实际座位',['房间书桌','共享工位','独立电话亭','大堂'])}
    ${select('network','网络',['Wi-Fi','有线','手机热点'])}
    ${input('upload','上传 Mbps',numberInput)}
    ${input('loss','丢包 %',numberInput.replace('1000000000','100'))}
    ${select('noise','关窗后',['安静','偶有车声','能听到施工','能听清隔壁说话','其他噪声'])}
    ${select('air','空调',['空调直吹座位','空调避开座位','没有空调'])}
    </div>
    <p data-record></p>
    <button type="button" data-copy-record>复制这次记录</button>
    <button type="button" data-clear>清空</button>
    <small role="status"></small>`;
  const fields=Array.from(form.querySelectorAll('[data-field]'));
  const copy=form.querySelector('[data-copy-record]'),out=form.querySelector('[data-record]'),status=form.querySelector('[role="status"]');
  if(city.timeZone) {
    try {
      const parts=new Intl.DateTimeFormat('en-US',{timeZone:city.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
      fields[0].max=['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('-');
    } catch { /* A missing timezone must not block observations. */ }
  }
  const update=()=>{
    const values=read(fields),record=deskRecord(city.name,values);
    const bad=fields.some(field=>field.validity.badInput||field.validity.stepMismatch||field.validity.rangeOverflow||field.validity.rangeUnderflow);
    out.textContent=!record||bad?'请检查日期和读数，丢包率在 0% 至 100% 之间。':record;
    copy.disabled=!record||bad||!values.spot||!values.network||fields.some(field=>!field.validity.valid)
      ||!(values.upload||values.loss||values.noise||values.air);
    status.textContent=copy.disabled?'填好日期、时间、座位、网络和至少一项实测结果即可复制。':'';
  };
  form.addEventListener('input',update);
  form.addEventListener('change',update);
  form.querySelector('[data-clear]').addEventListener('click',()=>{
    fields.forEach(field=>field.value='');
    update();
  });
  copy.addEventListener('click',async()=>{
    const text=out.textContent;
    try {
      await navigator.clipboard.writeText(text);
      if(text===out.textContent)status.textContent='已复制。';
    } catch {
      if(text===out.textContent){getSelection()?.selectAllChildren(out);status.textContent='请手动复制上方文字。';}
    }
  });
  update();
}

export function initStayTools(root,data) {
  const city={name:root.querySelector('h1')?.textContent.trim()||data.slug,timeZone:data.timeZone};
  for(const [id,build] of [['arrival',initArrival],['desk-check',initDesk]]){
    const panel=root.querySelector('#'+id);
    if(!panel)continue;
    const open=()=>{
      if(!panel.open)return;
      panel.removeEventListener('toggle',open);
      build(panel,city);
    };
    panel.addEventListener('toggle',open);
    const linked=location.hash==='#'+id;
    if(linked)panel.open=true;
    // Native details can already be open by the time the client arrives.
    open();
    if(linked){
      requestAnimationFrame(()=>panel.scrollIntoView({block:'start'}));
    }
  }
}
