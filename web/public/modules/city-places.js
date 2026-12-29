// Leaflet is vendored locally; only visible map tiles use OSM's tile service.
import {esc} from './ranking.js';
import {clusterPlaces} from './place-clusters.js';
const root=document.querySelector('[data-city-places]');
const safeWebsite=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
if(root){
 const stage=root.querySelector('.places-map'),list=root.querySelector('.places-list'),status=root.querySelector('[data-places-status]'),more=root.querySelector('[data-more-places]');
 let map,L,group,places=[],filter='all',limit=10,loaded=false,loading=false;
 const label=p=>p.name||(p.kind==='coworking'?'未命名共享办公':'未命名咖啡馆');
 let shown=[],groups=[];
 function details(p){
  const website=safeWebsite(p.website);
  return `<strong>${esc(label(p))}</strong><p>${p.kind==='coworking'?'共享办公':'咖啡馆'} · 距地图初始中心 ${(p.distanceM/1000).toFixed(1)} km</p>${p.openingHours?`<p>地图记录的营业时间：${esc(p.openingHours)}</p>`:''}<p>${p.laptop==='no'?'标注不允许使用电脑':p.laptop==='yes'?'标注可使用电脑':'能否带电脑办公还要问店家'}</p><a href="https://www.openstreetmap.org/${esc(p.id)}" target="_blank" rel="noopener noreferrer">查看地点 ↗</a>${website?` · <a href="${esc(website)}" target="_blank" rel="noopener noreferrer">官网 ↗</a>`:''}`;
 }
 const position=p=>[p.lat,p.lon];
 // Leave room for Leaflet's zoom buttons next to the popup close button.
 const popupOptions=()=>({maxWidth:Math.max(110,Math.min(280,stage.clientWidth-116)),maxHeight:170,autoPanPaddingTopLeft:[8,16],autoPanPaddingBottomRight:[54,8]});
 function showPlace(p){
  map.openPopup(details(p),position(p),popupOptions());
 }
 function openGroup({anchor,items}){
  if(items.length===1)return showPlace(anchor);
  const zoom=map.getZoom();
  if(zoom<map.getMaxZoom()){
   map.closePopup();
   map.setView(position(anchor),Math.min(zoom+(stage.clientWidth<520?1:2),map.getMaxZoom()));
   return;
  }
  // Several businesses may share the same OSM coordinates.
  const choices=items.map(p=>`<button type="button" data-show-place="${esc(p.id)}">${p.kind==='coworking'?'共享办公':'咖啡馆'} · ${esc(label(p))}</button>`).join('');
  map.openPopup(`<div class="place-choices">${choices}</div>`,position(anchor),popupOptions());
 }
 function drawMarkers(){
  const bounds=map.getBounds().pad(0.2);
  group.clearLayers();
  for(const cluster of groups){
   const {anchor,items}=cluster;
   if(!bounds.contains(position(anchor)))continue;
   const work=anchor.kind==='coworking',count=items.length;
   const text=count===1?(work?'W':'C'):(work?'W ':'')+count;
   const title=count===1?label(anchor):`${count} 处地点，含 ${items.filter(p=>p.kind==='coworking').length} 处共享办公。点击展开`;
   const size=count===1?28:42;
   const icon=L.divIcon({className:'place-marker '+anchor.kind,html:`<span aria-hidden="true">${text}</span>`,iconSize:[size,size],iconAnchor:[size/2,size/2]});
   // The paginated list provides keyboard access without hundreds of tab stops.
   L.marker(position(anchor),{icon,title,alt:title,keyboard:false}).on('click',()=>openGroup(cluster)).addTo(group);
  }
 }
 function regroup(){
  groups=clusterPlaces(shown,p=>map.project(position(p)),map.getZoom()<=13?68:48);
 }
 function render(){
  shown=places.filter(p=>filter==='all'||p.kind===filter);
  map.closePopup();
  regroup();
  drawMarkers();
  list.innerHTML=shown.slice(0,limit).map(p=>`<article class="place-list-item"><span class="place-dot ${p.kind}" aria-hidden="true"></span><div><strong>${esc(label(p))}</strong><small>${p.kind==='coworking'?'共享办公':'咖啡馆'} · ${(p.distanceM/1000).toFixed(1)} km</small></div><button type="button" data-show-place="${esc(p.id)}" aria-label="在地图定位${esc(label(p))}">定位</button><a href="https://www.openstreetmap.org/${esc(p.id)}" target="_blank" rel="noopener noreferrer" aria-label="查看${esc(label(p))}的地点资料">资料 ↗</a><button type="button" data-share-place="${esc(p.id)}" aria-label="分享${esc(label(p))}">分享</button></article>`).join('');
  more.hidden=shown.length<=limit;
  status.textContent=shown.length?`共 ${shown.length} 处，列表已显示 ${Math.min(limit,shown.length)} 处。点数字展开附近地点，也可在列表里定位。`:'这个分类还没有收录地点，可以换个分类看看。';
 }
 async function load(){
  if(loading||loaded)return;loading=true;stage.setAttribute('aria-busy','true');status.textContent='正在载入地图与地点…';
  try{
   await import(sitePath('/vendor/leaflet/leaflet.js'));L=window.L;
   const response=await fetch(sitePath('/places/'+encodeURIComponent(root.dataset.cityPlaces)+'.json'));
   if(response.ok){const data=await response.json();places=Array.isArray(data.places)?data.places:[];}else if(response.status!==404)throw new Error('地点读取失败');
   stage.replaceChildren();map=L.map(stage,{scrollWheelZoom:false,zoomAnimation:false}).setView([Number(root.dataset.lat),Number(root.dataset.lon)],13);
   L.tileLayer(sitePath('/map-tiles/{z}/{x}/{y}.png'),{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map).on('tileerror',()=>{status.textContent='部分底图未载入，地点标记与列表仍可使用。';});
   map.zoomControl.setPosition('topright');group=L.layerGroup().addTo(map);
   map.on('zoomend',regroup).on('moveend',drawMarkers);
   render();loaded=true;stage.focus({preventScroll:true});
  }catch{
   if(map){map.remove();map=null;}stage.innerHTML='<button type="button" data-load-places>重新加载地图</button>';status.textContent='地图暂时未能载入，可重试或在 OpenStreetMap 打开。';
  }finally{loading=false;stage.setAttribute('aria-busy','false');}
 }
 root.addEventListener('click',async event=>{
  if(event.target.closest('[data-load-places]'))await load();
  const button=event.target.closest('[data-place-filter]');
  if(button){filter=button.dataset.placeFilter;limit=10;root.querySelectorAll('[data-place-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));if(!loaded)await load();else render();}
  const locate=event.target.closest('[data-show-place]');
  if(locate){
   const p=shown.find(item=>item.id===locate.dataset.showPlace);
   if(p){
    // Reserve room above the pin for its details, even on a 320px screen.
    const zoom=Math.max(16,map.getZoom());
    const center=map.unproject(map.project(position(p),zoom).subtract([0,68]),zoom);
    map.setView(center,zoom,{animate:false});
    showPlace(p);
    stage.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});
   }
  }
  const share=event.target.closest('[data-share-place]');
  if(share){const p=places.find(place=>place.id===share.dataset.sharePlace);if(p){const [{createShare},{openShare}]=await Promise.all([import('./share-model.js'),import('./share-ui.js')]);openShare(createShare({kind:'place',title:label(p),subtitle:document.querySelector('h1')?.textContent.trim()||'',url:'https://www.openstreetmap.org/'+p.id,facts:[{label:'地图记录',value:p.kind==='coworking'?'共享办公':'咖啡馆',note:p.laptop==='no'?'标注不允许使用电脑':p.laptop==='yes'?'标注可用电脑，仍需确认店规':'能否办公请先问店家'}],caveats:['OSM 地点记录不代表工位许可、网络质量或实时营业状态。'],sources:[{title:'© OpenStreetMap contributors / ODbL',url:'https://www.openstreetmap.org/'+p.id}]}),share);}}
  if(event.target.closest('[data-more-places]')){limit+=10;render();}
 });
}
import {sitePath} from './site-path.js';
