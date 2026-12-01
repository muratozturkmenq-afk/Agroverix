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
 const colors=['#efb43c','#7785ff','#668347','#df762e','#8065aa','#398d86','#b55d67','#81877b'];
 const rows=entries.filter(row=>row.amount>0).map((row,index)=>({...row,index})).sort((a,b)=>b.amount-a.amount);
 if(!rows.length){section.append(el('p','Bu sezonda hesaplanabilir uygulama gideri yok.','advice-empty'));parent.append(section);return;}
 const chart=el('div',undefined,'advice-chart'),desktop=el('div',undefined,'advice-chart-desktop'),mobile=el('div',undefined,'advice-chart-mobile');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),title=document.createElementNS(ns,'title'),desc=document.createElementNS(ns,'desc');
 const width=Math.max(720,rows.length*92+48),height=300,left=24,right=24,base=222,plotTop=42,plotHeight=base-plotTop,step=(width-left-right)/rows.length;
 svg.setAttribute('viewBox','0 0 '+width+' '+height);svg.setAttribute('role','img');svg.setAttribute('aria-label','Uygulama masrafları büyükten küçüğe sıralanmış sütun grafiği; tutarlar sütunların üstünde, yüzdeler sütunların içinde gösterilir');
 title.textContent='Uygulama masrafları · büyükten küçüğe';desc.textContent='Her sütun bir masraf türünü gösterir. Sütun yüksekliği toplam içindeki payla orantılıdır. Tutar ₺ olarak sütunun üstünde, yüzde içinde yer alır.';svg.append(title,desc);
 const maxShare=Math.max(...rows.map(row=>row.share),1);
 const splitName=value=>{if(value.length<=12)return[value];const words=value.split(' ');if(words.length<2)return[value];let best=1,balance=Infinity;for(let i=1;i<words.length;i++){const delta=Math.abs(words.slice(0,i).join(' ').length-words.slice(i).join(' ').length);if(delta<balance){balance=delta;best=i;}}return[words.slice(0,best).join(' '),words.slice(best).join(' ')];};
 rows.forEach((row,index)=>{
  const x=left+step*index+step/2,barWidth=Math.min(58,step*.62),barHeight=Math.max(3,plotHeight*row.share/maxShare),y=base-barHeight,color=colors[row.index%colors.length];
  const bar=document.createElementNS(ns,'rect');bar.setAttribute('x',x-barWidth/2);bar.setAttribute('y',y);bar.setAttribute('width',barWidth);bar.setAttribute('height',barHeight);bar.setAttribute('rx','5');bar.setAttribute('fill',color);bar.setAttribute('aria-label',row.label+' '+money(row.amount)+' '+percent(row.share));svg.append(bar);
  const amount=document.createElementNS(ns,'text');amount.setAttribute('x',x);amount.setAttribute('y',Math.max(26,y-9));amount.setAttribute('text-anchor','middle');amount.setAttribute('font-size','11');amount.setAttribute('font-weight','700');amount.setAttribute('fill','#111');amount.textContent=money(row.amount);svg.append(amount);
  const pctY=barHeight>=30?y+barHeight/2+4:base-8;
  const pctBox=document.createElementNS(ns,'rect');pctBox.setAttribute('x',x-29);pctBox.setAttribute('y',pctY-12);pctBox.setAttribute('width','58');pctBox.setAttribute('height','19');pctBox.setAttribute('rx','9');pctBox.setAttribute('fill','#fffdf5');pctBox.setAttribute('stroke','#26301f');pctBox.setAttribute('stroke-width','.7');pctBox.setAttribute('pointer-events','none');svg.append(pctBox);
  const pct=document.createElementNS(ns,'text');pct.setAttribute('x',x);pct.setAttribute('y',pctY+2);pct.setAttribute('text-anchor','middle');pct.setAttribute('font-size','10');pct.setAttribute('font-weight','700');pct.setAttribute('fill','#111');pct.setAttribute('pointer-events','none');pct.textContent=percent(row.share);svg.append(pct);
  const category=document.createElementNS(ns,'text');category.setAttribute('x',x);category.setAttribute('y',base+20);category.setAttribute('text-anchor','middle');category.setAttribute('font-size','10');category.setAttribute('font-weight','600');category.setAttribute('fill','#111');
  for(const[lineIndex,line]of splitName(row.label).entries()){const span=document.createElementNS(ns,'tspan');span.setAttribute('x',x);span.setAttribute('dy',lineIndex?'13':'0');span.textContent=line;category.append(span);}svg.append(category);
 });
 const axis=document.createElementNS(ns,'line');axis.setAttribute('x1',left);axis.setAttribute('x2',width-right);axis.setAttribute('y1',base);axis.setAttribute('y2',base);axis.setAttribute('stroke','#727765');axis.setAttribute('stroke-width','1');svg.append(axis);
 desktop.append(svg);
 for(const row of rows){
  const item=el('div',undefined,'advice-chart-mobile-row'),head=el('div',undefined,'advice-chart-mobile-head');head.append(el('span',row.label,'advice-chart-mobile-name'),el('strong',money(row.amount),'advice-chart-mobile-amount'));
  const track=el('div',undefined,'advice-chart-mobile-track'),fill=el('span',undefined,'advice-chart-mobile-fill'),share=el('strong',percent(row.share),'advice-chart-mobile-share');
  fill.style.width=Math.max(1.5,row.share/maxShare*100)+'%';fill.style.backgroundColor=colors[row.index%colors.length];track.append(fill,share);track.setAttribute('role','img');track.setAttribute('aria-label',row.label+': '+percent(row.share)+' · '+money(row.amount));item.append(head,track);mobile.append(item);
 }
 chart.append(desktop,mobile);section.append(chart);parent.append(section);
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
