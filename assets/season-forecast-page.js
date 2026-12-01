import {seasonCostChart} from './season-cost-chart.js?v=summary-chart-v1';
import {farmFinance,operationLabels} from './farm-finance.js?v=currency-symbol-v1';
import {expenseAnalysis} from './expense-analysis-model.js?v=home-season-v1';
import {farmProfitScenarios} from './profitability-advice.js?v=profit-v1';
import {farmSeasonTotals} from './farm-season-totals.js?v=farm-totals-v1';
import {renderFarmTotals,clearFarmTotals} from './farm-totals-view.js?v=farm-totals-v1';
import {readAll} from './inventory-data.js?v=currency-symbol-v1';
import {t,locale,areaDisplay,areaStored,perAreaDisplay,perAreaStored} from './regional-format.js?v=international-v1';
import {ready as regionalReady,client as regionalClient} from './regional-context.js?v=stable-tr-v1';
await regionalReady;
const I=window.AgroIntl;
const __avt=s=>I.t(s);
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.1/+esm';
import { renderSimulators } from './season-simulator.js?v=compact-input-layout-v1';
import {currentReportYear,seasonFarms} from './season-scope.js?v=season-scope-v1';
const cfg=window.AGROVERIX_SUPABASE||{},container=document.querySelector('#farm-simulators'),message=document.querySelector('#sim-message'),login=document.querySelector('.nav-in > a.btn');
const totalsRoot=document.querySelector('#forecast-season-totals'),chartHost=document.querySelector('#forecast-cost-chart');
let costChart=null;
function clearCostChart(){costChart?.dispose();costChart=null;chartHost.replaceChildren();}
let totalFarms=[],totalRecords=[],totalYear='',previewOverrides=new Map(),building=false;
function formatMoney(value){return value===null||!Number.isFinite(value)?'—':Number(value).toLocaleString(locale,{minimumFractionDigits:0,maximumFractionDigits:2})+' '+t('TL');}
function formatPercent(value){return value===null||!Number.isFinite(value)?'—':Number(value).toLocaleString(locale,{maximumFractionDigits:2})+' %';}
function reportNode(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function renderForecastReports(){
 const cards=[...container.querySelectorAll('.farm-simulator[data-farm-id]')];
 for(const card of cards){
  const farm=totalFarms.find(item=>item.id===card.dataset.farmId);if(!farm)continue;
  const body=card.querySelector('.farm-simulator-body');if(!body)continue;
  let panel=body.querySelector('.forecast-advice-report');if(!panel){panel=reportNode('section','forecast-advice-report');panel.setAttribute('aria-label','Sezon gidişatı ve kârlılık raporu');body.append(panel);}
  panel.replaceChildren();
  const season=(farm.farmer_seasons||[]).find(item=>String(item.season_year)===String(totalYear)),cost=farmFinance(farm,totalRecords,totalYear,previewOverrides.get(farm.id)||{}),expense=expenseAnalysis(farm,totalRecords,totalYear),scenario=farmProfitScenarios(cost);
  const title=reportNode('h4','forecast-advice-title','Sezon Gidişatı ve Kârlılık Raporu');panel.append(title);
  const metrics=reportNode('div','forecast-advice-metrics');
  const addMetric=(label,value,format='money')=>{const item=reportNode('div','forecast-advice-metric'),caption=reportNode('span','',label),amount=reportNode('strong','',format==='percent'?formatPercent(value):formatMoney(value));item.append(caption,amount);metrics.append(item);};
  addMetric('Bugüne Kadarki Gerçekleşen Maliyet',cost.total);
  addMetric('Tahmini Hasat Cirosu',cost.expected.revenue);
  addMetric('Tahmini Destekleme',cost.expected.support);
  addMetric('Mevcut Verilerle Tahmini Kâr / Zarar',cost.expected.profit);
  addMetric('Tahmini Başa Baş Satış Fiyatı',scenario.breakEvenPrice,'money');
  panel.append(metrics);
  const statusTitle=reportNode('h5','forecast-advice-subtitle','Anlık Durum'),status=reportNode('ul','forecast-advice-list');
  if(cost.missing)status.append(reportNode('li','',cost.missing+' masraf kaydının maliyeti eksik. Bu kayıtlar tamamlanmadan mevcut maliyet ve kârlılık güvenilir biçimde hesaplanamaz.'));
  else if(cost.total===0)status.append(reportNode('li','','Henüz gerçekleşen masraf kaydı yok. Sıfır görünen maliyet, sezonun masrafsız tamamlanacağı anlamına gelmez.'));
  else status.append(reportNode('li','',totalYear+' sezonunda bugüne kadar girilen uygulama ve personel masrafları'+(cost.rent>0?' ile sezonluk kira':'')+' toplam '+formatMoney(cost.total)+'. Bu tutar sezonun şimdiye kadarki gerçekleşen maliyetidir.'));
  if(expense?.count){
   const top=expense.entries.find(item=>item.amount>0);
   if(top)status.append(reportNode('li','', 'Şu ana kadarki en büyük uygulama masrafı '+(top.key==='personnel'?'Personel Gideri':operationLabels[top.key]||'Diğer Uygulama')+': '+formatMoney(top.amount)+'. Uygulama masraflarının %'+Number(top.share).toLocaleString(locale,{maximumFractionDigits:2})+' kısmı.'));
   if(expense.first&&expense.last){const date=value=>new Date(value+'T12:00:00').toLocaleDateString(locale);status.append(reportNode('li','', 'Masraf analizi '+date(expense.first)+' – '+date(expense.last)+' tarihli uygulama kayıtlarını kapsıyor.'));}
  }else status.append(reportNode('li','','Henüz uygulama masrafı kaydedilmemiş.'));
  panel.append(statusTitle,status);
  const projectionTitle=reportNode('h5','forecast-advice-subtitle','Sezon Sonu Öngörüsü'),projection=reportNode('p','forecast-advice-copy');
  if(cost.expected.kg===null||cost.expected.revenue===null)projection.textContent='Verim ve satış fiyatı tahminini tamamladığında sezon sonu gelir ve kârlılık öngörüsü oluşur. Destekleme tahmini bu hesaba gelir olarak eklenir; hasat cirosundan ayrı tutulur.';
  else{
   const yieldPerArea=season?.expected_yield,price=season?.expected_price;
   projection.textContent='Girdiğin '+Number(yieldPerArea).toLocaleString(locale,{maximumFractionDigits:2})+' kg/da verim ve '+Number(price).toLocaleString(locale,{maximumFractionDigits:2})+' '+t('TL')+'/kg satış fiyatıyla '+Number(cost.expected.kg).toLocaleString(locale,{maximumFractionDigits:2})+' kg ürün ve '+formatMoney(cost.expected.revenue)+' hasat cirosu öngörülüyor. '+formatMoney(cost.expected.support)+' destekleme eklendiğinde, bugüne kadar kaydedilen maliyetlerle tahmini sonuç '+formatMoney(cost.expected.profit)+' kâr/zarar.';
  }
  const caveat=reportNode('p','forecast-advice-caveat','Bu bir sezon içi öngörüdür; gelecekte yapılacak masraflar henüz maliyete dahil değildir. Sezon ilerledikçe yeni masraflarını ve değişen verim/fiyat tahminlerini kaydet; sonuç anında yeniden hesaplanır.');
  panel.append(projectionTitle,projection,caveat);
  const adviceTitle=reportNode('h5','forecast-advice-subtitle','Kârlılık Önerileri'),advice=reportNode('ul','forecast-advice-list');
  if(cost.missing)advice.append(reportNode('li','','Eksik masraf tutarlarını ve tarla uygulama kayıtlarını tamamla. Güncel maliyet netleşince fiyat ve verim hedefinin kârlılığa etkisini yeniden değerlendir.'));
  if(cost.expected.revenue===null)advice.append(reportNode('li','','Sezon başı verim ve satış fiyatı tahminini gir. Hedeflerini güncel masraflarla karşılaştırarak hangi seviyede başa baş olacağını görebilirsin.'));
  else if(cost.expected.profit<0){
   advice.append(reportNode('li','','Mevcut tahminler ve bugüne kadarki maliyetlerle sezon sonunda zarar riski görünüyor. Başa baş satış fiyatını satış hedefinle karşılaştır; yeni masraflar eklenmeden önce gelir ve gider varsayımlarını gözden geçir.'));
   if(scenario.breakEvenPrice!==null)advice.append(reportNode('li','','Destekleme hesaba katıldığında mevcut maliyeti karşılayan tahmini satış fiyatı '+Number(scenario.breakEvenPrice).toLocaleString(locale,{maximumFractionDigits:2})+' '+t('TL')+'/kg. Piyasa tekliflerini bu eşikle karşılaştır.'));
  }else{
   advice.append(reportNode('li','','Mevcut tahminlerle sonuç şu an pozitif görünüyor. Henüz yapılmamış sezon masrafları bu kârı azaltabileceği için yeni giderleri ekledikçe öngörüyü tekrar kontrol et.'));
   if(scenario.breakEvenPrice!==null)advice.append(reportNode('li','','Tahmini başa baş fiyatın '+Number(scenario.breakEvenPrice).toLocaleString(locale,{maximumFractionDigits:2})+' '+t('TL')+'/kg. Satış tekliflerini bu seviyenin üzerinde kalan net fiyat üzerinden karşılaştır.'));
  }
  const largest=expense?.entries.find(item=>item.amount>0);
  if(largest)advice.append(reportNode('li','','Bütçeni en çok etkileyen '+(largest.key==='personnel'?'personel gideri':operationLabels[largest.key]||'uygulama')+' kaleminde, gerekli miktar ve uygulama sonucunu koruyarak aynı kapsamlı ürün/hizmet tekliflerini fiyat, teslimat ve vade yönünden karşılaştır.'));
  advice.append(reportNode('li','','Verimi artırmaya yönelik ek bir harcama yapmadan önce beklenen ek ürün gelirinden bu harcamanın bedelini çıkar. Gerekli gübre veya ilaç uygulamasını yalnız maliyeti düşürmek için azaltma.'));
  panel.append(adviceTitle,advice);
 }
}
function updateTotals(){if(!building)renderFarmTotals(totalsRoot,farmSeasonTotals(totalFarms,totalRecords,totalYear,{forecast:true,overrides:previewOverrides}),{forecast:true,draft:Boolean(container.querySelector('.sim-forecast-form[data-dirty="true"]'))});renderForecastReports();}
function clearSimulators(){clearCostChart();clearFarmTotals(totalsRoot);totalFarms=[];totalRecords=[];previewOverrides.clear();container.querySelectorAll('.crop-timeline-visual').forEach(v=>v.dispose?.());container.replaceChildren();}
function guest(){clearSimulators();message.textContent=__avt("Kendi tarlaların için sezon sonu tahmini yapmak ve tahminlerini saklamak için hesabına giriş yap.");}
if(!cfg.url||!cfg.publishableKey){message.textContent=__avt("Kayıt servisine bağlanılamadı. Sayfayı yenileyerek tekrar dene.");}
else{
 const client=(regionalClient||createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}));
 let activeSession=null,generation=0,signature=null,channel=null,refreshTimer=0,pendingLoad=null;
 function loginState(session){if(!login)return;login.textContent=session?__avt("Çıkış yap"):__avt("Giriş Yap");login.href='ciftci-bilgi.html?next=sezon-sonu-tahmini.html';login.onclick=session?async event=>{event.preventDefault();await client.auth.signOut();location.assign('sezon-sonu-tahmini.html');}:null;}
 async function load(session,{quiet=false}={}){
  if(activeSession?.user.id!==session?.user.id){clearSimulators();signature=null;}activeSession=session;const request=++generation;loginState(session);
  if(!session){signature=null;guest();return;}
  if(!quiet)message.textContent=__avt("Tarlaların yükleniyor…");
  let allFarms,allRecords;try{[allFarms,allRecords]=await Promise.all([readAll(client,'farmer_farms',session.user.id,'*,farmer_seasons(*)'),readAll(client,'farmer_operations',session.user.id)]);}
  catch(error){if(request===generation){signature=null;clearSimulators();message.textContent=__avt("Sezon bilgileri yüklenemedi. Sayfayı yenileyerek tekrar dene.");}return;}
  if(request!==generation)return;allFarms.sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
  const year=currentReportYear(),farms=seasonFarms(allFarms,year),records=allRecords.filter(r=>String(r.season_year)===year),nextSignature=JSON.stringify([session.user.id,year,farms,records]);
  if(quiet&&signature===nextSignature)return;signature=nextSignature;
  totalFarms=farms;totalRecords=records;totalYear=year;previewOverrides=new Map();building=true;
  try{renderSimulators(farms,records,client,session.user,updateTotals,(id,values)=>{previewOverrides.set(id,values);updateTotals();});}finally{building=false;}
  updateTotals();clearCostChart();if(farms.length){costChart=seasonCostChart(farms,records,year);chartHost.append(costChart);}
  message.textContent=farms.length?year+' sezonunun ekili tarlaları gösteriliyor.':year+' sezonunda kayıtlı ekili tarla yok.';
 }
 async function refresh(){if(!activeSession||document.hidden||pendingLoad)return;pendingLoad=load(activeSession,{quiet:true});try{await pendingLoad;}finally{pendingLoad=null;}}
 function subscribe(session){if(channel){client.removeChannel(channel);channel=null;}if(!session)return;channel=client.channel('season-forecast-'+session.user.id);['farmer_operations','farmer_seasons','farmer_farms'].forEach(table=>channel.on('postgres_changes',{event:'*',schema:'public',table,filter:'user_id=eq.'+session.user.id},()=>{clearTimeout(refreshTimer);refreshTimer=setTimeout(refresh,350);}));channel.subscribe();}
 window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 let poll=setInterval(refresh,30000);
 window.addEventListener('pagehide',event=>{clearInterval(poll);clearTimeout(refreshTimer);if(channel){client.removeChannel(channel);channel=null;}if(!event.persisted)clearSimulators();});
 window.addEventListener('pageshow',event=>{if(event.persisted){clearInterval(poll);poll=setInterval(refresh,30000);subscribe(activeSession);refresh();}});
 const {data}=await client.auth.getSession();await load(data.session);subscribe(data.session);
 client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'||event==='SIGNED_OUT')setTimeout(()=>{load(session);subscribe(session);},0);});
}
