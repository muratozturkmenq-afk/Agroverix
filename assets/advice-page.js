import {ready as regionalReady,client as regionalClient} from './regional-context.js?v=stable-tr-v1';
import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.1/+esm';
import {areaDisplay,perAreaDisplay} from './regional-format.js?v=international-v1';
import {today} from './inventory-data.js?v=currency-symbol-v1';
import {currentReportYear} from './report-seasons.js?v=season-export-v1';
import {loadAdviceData} from './advice-data.js?v=advice-v1';
import {buildAdviceReport} from './advice-model.js?v=per-farm-report-v1';
await regionalReady;
const I=window.AgroIntl,$=id=>document.getElementById(id),params=new URLSearchParams(location.search),cfg=window.AGROVERIX_SUPABASE||{};
const number=n=>Number(n).toLocaleString(I.locale,{maximumFractionDigits:2}),money=n=>Number(n).toLocaleString(I.locale,{minimumFractionDigits:0,maximumFractionDigits:0})+' '+I.t('TL'),percent=n=>number(n)+' %';
const format={number,money,percent,area:n=>number(areaDisplay(n))+' '+I.t('da'),perArea:perAreaDisplay,areaUnit:I.t('da'),priceUnit:I.t('TL/kg'),currencyUnit:I.t('TL')};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let client=null,session=null,data=null,loading=false,queued=false,generation=0,lastLoad=0,first=true,poll=null;
function say(text,error=false){$('advice-status').textContent=text;$('advice-status').classList.toggle('is-error',error);}
function controls(){const available=Boolean(session&&data);$('advice-year').disabled=!available||loading;$('advice-farm').disabled=!available||loading;$('advice-refresh').disabled=!session||loading;}
function selections(){
 const yearSelect=$('advice-year'),farmSelect=$('advice-farm'),wantedYear=first?params.get('year')||currentReportYear():yearSelect.value||currentReportYear(),wantedFarm=first?params.get('farm')||'':farmSelect.value;
 const years=new Set([currentReportYear()]);data.farms.forEach(f=>(f.farmer_seasons||[]).forEach(s=>years.add(String(s.season_year))));for(const key of ['staff','schedules','sales','plannedPayments','plannedReceipts'])for(const row of data[key])years.add(String(row.season_year));for(const p of data.purchases)if(p.purchase_date)years.add(String(p.season_year||p.purchase_date.slice(0,4)));
 const valid=[...years].filter(y=>/^[1-9][0-9]{3}$/.test(y)).sort((a,b)=>b-a);yearSelect.replaceChildren(...valid.map(y=>new Option(y,y)));yearSelect.value=valid.includes(wantedYear)?wantedYear:currentReportYear();
 const farms=data.farms.filter(f=>(f.farmer_seasons||[]).some(s=>String(s.season_year)===yearSelect.value));farmSelect.replaceChildren(new Option('Tüm Tarlalar',''),...farms.map(f=>new Option(f.name+' · '+f.farmer_seasons.find(s=>String(s.season_year)===yearSelect.value).crop,f.id)));if(farms.some(f=>f.id===wantedFarm))farmSelect.value=wantedFarm;first=false;
}
function value(metric){
 if(metric.value===null||metric.value===undefined||typeof metric.value==='number'&&!Number.isFinite(metric.value))return '—';
 const n=metric.value;switch(metric.type){case 'money':return money(n);case 'percent':return percent(n);case 'perArea':return money(perAreaDisplay(n))+'/'+I.t('da');case 'yield':return number(perAreaDisplay(n))+' kg/'+I.t('da');case 'price':return number(n)+' '+I.t('TL/kg');case 'kg':return number(n)+' kg';default:return number(n);}
}
function list(parent,title,rows){if(!rows?.length)return;parent.append(el('h4',title));const ul=el('ul');rows.forEach(text=>ul.append(el('li',text)));parent.append(ul);}
function metrics(parent,rows){if(!rows?.length)return;const dl=el('dl',undefined,'advice-metrics');for(const metric of rows){const cell=el('div');cell.append(el('dt',metric.label),el('dd',value(metric)));dl.append(cell);}parent.append(dl);}
function renderDistribution(parent,entries){
 const section=el('section',undefined,'advice-distribution');section.append(el('h4','Uygulama Masraflarının Dağılımı'));
 if(!entries?.length){section.append(el('p','Bu sezonda hesaplanabilir uygulama gideri yok.','advice-empty'));parent.append(section);return;}
 const layout=el('div',undefined,'advice-distribution-layout'),chart=el('div',undefined,'advice-pie');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),title=document.createElementNS(ns,'title');
 const colors=['#efb43c','#7785ff','#668347','#df762e','#8065aa','#398d86','#b55d67','#81877b'];
 const active=entries.map((row,index)=>({...row,index})).filter(row=>row.amount>0);
 let angle=-Math.PI/2;
 const segments=active.map(row=>{const start=angle,end=start+row.share/100*Math.PI*2,mid=(start+end)/2;angle=end;return{...row,start,end,mid,side:Math.cos(mid)<0?'left':'right',idealY:Math.sin(mid)};});
 const sideCounts={left:segments.filter(x=>x.side==='left').length,right:segments.filter(x=>x.side==='right').length};
 const height=Math.max(320,Math.max(sideCounts.left,sideCounts.right)*42+48),cx=280,cy=height/2,r=82;
 svg.setAttribute('viewBox','0 0 560 '+height);svg.setAttribute('role','img');svg.setAttribute('aria-label','Masraf adları ve yüzdeleri pasta grafiğin dışında, renkli çizgilerle ilgili dilimlere bağlanmıştır');
 title.textContent='Uygulama masrafları; dış etiketlerde masraf adı ve yüzde, yan tabloda ₺ tutarı';svg.append(title);
 const positions=new Map();
 for(const side of ['left','right']){
  const items=segments.filter(x=>x.side===side).sort((a,b)=>a.idealY-b.idealY),top=22,bottom=height-22;
  items.forEach((item,i)=>positions.set(item.index,top+(i+1)*(bottom-top)/(items.length+1)));
 }
 for(const item of segments){
  let shape;
  if(item.share>=99.999999){shape=document.createElementNS(ns,'circle');shape.setAttribute('cx',cx);shape.setAttribute('cy',cy);shape.setAttribute('r',r);}
  else{shape=document.createElementNS(ns,'path');shape.setAttribute('d','M '+cx+' '+cy+' L '+(cx+r*Math.cos(item.start))+' '+(cy+r*Math.sin(item.start))+' A '+r+' '+r+' 0 '+(item.share>50?1:0)+' 1 '+(cx+r*Math.cos(item.end))+' '+(cy+r*Math.sin(item.end))+' Z');}
  shape.setAttribute('fill',colors[item.index%colors.length]);shape.setAttribute('stroke','#fffdf5');shape.setAttribute('stroke-width','1.2');
  const tip=document.createElementNS(ns,'title');tip.textContent=item.label+': '+money(item.amount)+' · '+percent(item.share);shape.append(tip);svg.append(shape);
  const y=positions.get(item.index),edgeX=cx+(r+2)*Math.cos(item.mid),edgeY=cy+(r+2)*Math.sin(item.mid),anchorX=item.side==='left'?153:407,color=colors[item.index%colors.length];
  const leader=document.createElementNS(ns,'line');leader.setAttribute('x1',edgeX);leader.setAttribute('y1',edgeY);leader.setAttribute('x2',anchorX);leader.setAttribute('y2',y);leader.setAttribute('stroke',color);leader.setAttribute('stroke-width','1.4');svg.append(leader);
  const name=document.createElementNS(ns,'text');name.setAttribute('x',item.side==='left'?'5':'421');name.setAttribute('y',y-2);name.setAttribute('font-size','11');name.setAttribute('font-weight','700');name.setAttribute('fill','#111');name.textContent=item.label;svg.append(name);
  const share=document.createElementNS(ns,'text');share.setAttribute('x',item.side==='left'?'5':'421');share.setAttribute('y',y+12);share.setAttribute('font-size','10.5');share.setAttribute('fill','#111');share.textContent=percent(item.share);svg.append(share);
 }
 chart.append(svg);
 const tableWrap=el('div',undefined,'advice-distribution-table-wrap'),table=el('table',undefined,'advice-distribution-table'),caption=document.createElement('caption');caption.textContent='Masraf tutarları';table.append(caption);
 const thead=document.createElement('thead'),head=document.createElement('tr');['Masraf','Tutar'].forEach(label=>head.append(el('th',label)));thead.append(head);table.append(thead);
 const tbody=document.createElement('tbody');entries.forEach((row,index)=>{const tr=document.createElement('tr'),name=el('th',undefined,'advice-distribution-name');name.scope='row';const dot=el('span',undefined,'advice-distribution-dot');dot.style.setProperty('--distribution-color',colors[index%colors.length]);dot.setAttribute('aria-hidden','true');name.append(dot,document.createTextNode(row.label));tr.append(name,el('td',money(row.amount)));tbody.append(tr);});table.append(tbody);tableWrap.append(table);layout.append(chart,tableWrap);section.append(layout);parent.append(section);
}
function renderCard(c,mode){
 const host=el('article',undefined,'advice-card'+(c.warning?' is-warning':''));host.append(el('h3',c.title));
 if(mode==='status'){
  metrics(host,c.metrics);
  if(c.distribution!==undefined)renderDistribution(host,c.distribution);
  if(c.distribution!==undefined)list(host,'Masraf Yorumları',c.comments);
  else{list(host,'Analiz',c.analysis);list(host,'Mevcut Durum',c.comments);}
 }else{
  if(c.profitBasis){const basis=el('p',c.profitBasis,'advice-profit-basis');host.append(basis);metrics(host,c.profitMetrics);}
  if(c.profitComments)list(host,'Kârlılığına Etkisi',c.profitComments);
  list(host,c.profitBasis?'Öncelik Verebileceğin Adımlar':'Kârlılığını Artırmak İçin Öneriler',c.suggestions);
 }
 if(c.href){const link=el('a',c.label,'advice-record-link');link.href=c.href;host.append(link);}return host;
}
function renderFieldCard(c){
 const host=el('article',undefined,'advice-card advice-farm-report');host.append(el('h2',c.title,'advice-farm-title'));
 const cost=el('section',undefined,'advice-report-block');cost.append(el('h3','Sezon Maliyeti','advice-block-title'));metrics(cost,c.metrics);renderDistribution(cost,c.distribution);list(cost,'Masraf Yorumları',c.comments);host.append(cost);
 const profit=el('section',undefined,'advice-report-block advice-report-profit');profit.append(el('h3','Kârlılık Önerileri','advice-block-title'));
 if(c.profitBasis)profit.append(el('p',c.profitBasis,'advice-profit-basis'));metrics(profit,c.profitMetrics);list(profit,'Kârlılığına Etkisi',c.profitComments);list(profit,'Öncelik Verebileceğin Adımlar',c.suggestions);host.append(profit);
 if(c.href){const link=el('a',c.label,'advice-record-link');link.href=c.href;host.append(link);}return host;
}
function renderSharedCard(c){
 const host=el('article',undefined,'advice-card');host.append(el('h4',c.title));metrics(host,c.metrics);list(host,'Mevcut Durum',[...(c.analysis||[]),...(c.comments||[])]);list(host,'Kârlılık Önerileri',c.suggestions);
 if(c.href){const link=el('a',c.label,'advice-record-link');link.href=c.href;host.append(link);}return host;
}
function render(){
 if(!data||!session)return;
 const open=new Set([...$('advice-sections').querySelectorAll('details[open]')].map(d=>d.id)),report=buildAdviceReport(data,{year:$('advice-year').value,farmId:$('advice-farm').value,today:today(),format});
 $('advice-sections').replaceChildren();$('advice-content').hidden=false;
 $('advice-scope').textContent=report.year+' sezonu · '+report.farmCount+' tarla · her tarla için maliyet dağılımı ve kârlılık değerlendirmesi';
 const fieldSection=report.sections.find(section=>section.id==='costs'),fieldCards=fieldSection?.cards.filter(card=>card.distribution!==undefined)||[];
 if(fieldCards.length){for(const card of fieldCards)$('advice-sections').append(renderFieldCard(card));}
 else $('advice-sections').append(el('p','Seçilen sezonda raporlanacak tarla kaydı bulunamadı.','advice-scope-note'));
 const sharedDetails=el('details',undefined,'advice-section advice-shared-section');sharedDetails.id='report-shared';
 const sharedSummary=el('summary');sharedSummary.append(el('span','İşletme Geneli · Ortak Kayıtlar'),el('small','Alışveriş, personel, ödeme, stok ve tahsilat'));sharedDetails.append(sharedSummary);
 const sharedBody=el('div',undefined,'advice-section-body');
 for(const section of report.sections.filter(section=>!['costs','forecast'].includes(section.id))){
  const cards=section.id==='payments'?section.cards:section.cards.slice(0,1);if(!cards.length)continue;
  const heading=el('h3',section.title,'advice-category-title');heading.style.cssText='margin:26px 0 10px;padding-bottom:8px;border-bottom:1px solid var(--advice-line);font:750 19px/1.35 Archivo,sans-serif;color:var(--advice-ink)';sharedBody.append(heading);
  sharedBody.append(el('p',section.scope,'advice-scope-note'));for(const card of cards)sharedBody.append(renderSharedCard(card));
 }
 sharedDetails.append(sharedBody);sharedDetails.open=open.has(sharedDetails.id);$('advice-sections').append(sharedDetails);
 const url=new URL(location.href);url.searchParams.set('year',$('advice-year').value);if($('advice-farm').value)url.searchParams.set('farm',$('advice-farm').value);else url.searchParams.delete('farm');history.replaceState(null,'',url);
}
async function refresh(){
 if(!session||!client)return;if(loading){queued=true;return;}loading=true;controls();const run=generation,uid=session.user.id;say('Kayıtların analiz ediliyor…');
 try{const result=await loadAdviceData(client,uid);if(run!==generation||session?.user.id!==uid)return;data=result;selections();render();lastLoad=Date.now();say(result.missing.length?'Bazı kayıtlar yüklenemedi. Etkilenen başlıklarda eksik veri uyarısı var; Yenile ile tekrar dene.':'Rapor güncel · '+new Date().toLocaleTimeString(I.locale,{hour:'2-digit',minute:'2-digit'}),!!result.missing.length);}
 catch(error){if(run===generation){data=null;$('advice-content').hidden=true;$('advice-sections').replaceChildren();say('Rapor yüklenemedi. Bağlantını kontrol edip Yenile düğmesiyle tekrar dene.',true);}}
 finally{loading=false;controls();if(queued){queued=false;refresh();}}
}
function account(next){generation++;session=next;data=null;lastLoad=0;first=true;$('advice-content').hidden=true;$('advice-sections').replaceChildren();$('advice-year').replaceChildren(new Option(currentReportYear(),currentReportYear()));$('advice-farm').replaceChildren(new Option('Tüm Tarlalar',''));$('advice-login').hidden=!!next;controls();if(next)refresh();else say('Kendi kayıtlarından rapor oluşturmak için giriş yap.');}
$('advice-year').addEventListener('change',()=>{if(!data)return;$('advice-farm').value='';selections();render();});$('advice-farm').addEventListener('change',render);$('advice-refresh').addEventListener('click',refresh);
const refreshVisible=()=>{if(session&&!document.hidden&&!loading&&Date.now()-lastLoad>30000)refresh();};window.addEventListener('focus',refreshVisible);document.addEventListener('visibilitychange',refreshVisible);poll=setInterval(refreshVisible,60000);window.addEventListener('pagehide',()=>clearInterval(poll));window.addEventListener('pageshow',event=>{if(event.persisted){clearInterval(poll);poll=setInterval(refreshVisible,60000);refreshVisible();}});
if(cfg.url&&cfg.publishableKey){client=regionalClient||createClient(cfg.url,cfg.publishableKey);const {data:auth,error}=await client.auth.getSession();if(error){account(null);say('Oturum alınamadı. Yeniden giriş yap.',true);}else account(auth.session);client.auth.onAuthStateChange((event,next)=>{if(['SIGNED_IN','SIGNED_OUT'].includes(event)&&session?.user.id!==next?.user.id)setTimeout(()=>account(next),0);});}
else{account(null);say('Kayıt servisine bağlanılamadı. Sayfayı yenileyerek tekrar dene.',true);}
