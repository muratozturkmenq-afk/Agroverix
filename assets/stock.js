import {t,locale,areaDisplay,areaStored,perAreaDisplay,perAreaStored} from './regional-format.js?v=international-v1';
import {ready as regionalReady,client as regionalClient} from './regional-context.js?v=stable-tr-v1';
await regionalReady;
const I=window.AgroIntl;
const __avt=s=>I.t(s);
import {expenseCategories,categoryLabel,categoryKind} from './expense-categories.js?v=international-v1';
import {parseNumberInput} from './number-input.js?v=international-v1';
import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.1/+esm';
import {units,fmt,money,loadInventory,readAll,totalsFor,stockError,today,converted,compatibleUnits} from './inventory-data.js?v=currency-symbol-v1';
import {serviceTypes,operationLabels,seasonFor} from './farm-finance.js?v=currency-symbol-v1';
import {costPerDecare} from './operation-cost.js?v=international-v1';

import {inventoryLots,displayPurchaseQuantity,purchaseFactor,stockValuation} from './inventory-lots.js?v=inventory-lots-stock-loss-v1';
const $=s=>document.querySelector(s),cfg=window.AGROVERIX_SUPABASE||{};
let client=null,session=null,items=[],purchases=[],operations=[],farms=[],losses=[],ready=false,loading=false,queued=false,generation=0,saving=false,channel=null;
const expanded=new Set(),unlinkedChoices=new Map();
const date=value=>value?new Date(value+'T12:00:00').toLocaleDateString(I.locale):'—';
const normalize=value=>String(value||'').trim().toLocaleLowerCase('tr-TR');
function el(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
function message(text,error=false){$('#inventory-status').textContent=text;$('#inventory-status').classList.toggle('is-error',error);}
function metric(list,label,value){const d=el('div');d.append(el('dt',label),el('dd',value));list.append(d);}
function itemLabel(item){return item.name+(item.brand?' · '+item.brand:'');}
function dealers(receipts){return [...new Map(receipts.filter(p=>p.supplier?.trim()).map(p=>[normalize(p.supplier),p.supplier.trim()])).values()];}
function applicationTotal(record){
 if(record.cost_basis==='field_total'){
  const value=record.total_cost==null||record.total_cost===''?NaN:Number(record.total_cost);
  return Number.isFinite(value)&&value>=0?value:null;
 }
 const farm=farms.find(f=>f.id===record.farm_id),area=Number(seasonFor(farm||{},record.season_year)?.area_decare||farm?.area_decare),per=costPerDecare(record,area);
 return per!==null&&area>0?per*area:null;
}
function trackItems(){
 const purchased=new Set(purchases.map(p=>p.item_id)),used=new Set(operations.map(r=>r.inventory_item_id));
 const lost=new Set(losses.map(r=>r.item_id));return items.filter(i=>purchased.has(i.id)||used.has(i.id)||lost.has(i.id)||Number(i.stock_quantity)>0);
}
function nameButton(text,expanded,controls,action){
 const b=el('button',text,'stock-name-button');b.type='button';b.setAttribute('aria-expanded',String(expanded));b.setAttribute('aria-controls',controls);b.addEventListener('click',action);return b;
}
function quantityRow(values){
 const dl=el('dl',undefined,'stock-quantity-grid');values.forEach(([label,value])=>metric(dl,label,value));return dl;
}
function detailTotal(label,value){const box=el('div',undefined,'stock-row-total');box.append(el('span',label),el('b',value));return box;}
function amountBasedItem(item){if(!(categoryKind(item?.category)==='service'||item?.category==='fuel'&&item.base_unit==='adet'))return false;const rows=purchases.filter(p=>p.item_id===item.id),q=rows.reduce((n,p)=>n+Number(p.quantity),0),cost=rows.reduce((n,p)=>n+Number(p.total_cost),0);return q>0&&Math.abs(cost/q-1)<1e-8;}
function applicationRows(totals,item,lot=null){
 const uses=el('div',undefined,'stock-usage-list');
 totals.uses.slice().sort((a,b)=>a.operation_date.localeCompare(b.operation_date)||a.id.localeCompare(b.id)).forEach(record=>{
  const row=el('article',undefined,'stock-usage'),values=el('dl',undefined,'stock-usage-metrics'),farm=farms.find(f=>f.id===record.farm_id),total=applicationTotal(record),allocated=record.lot_quantity??Number(record.inventory_quantity||0),shownTotal=record.lot_quantity!=null&&record.inventory_quantity>0&&total!==null?total*allocated/Number(record.inventory_quantity):total;
  const field=el('div');field.append(el('dt',__avt("Tarla Adı")));const fieldValue=el('dd');
  if(farm){const link=el('a',farm.name);link.href='tarla-detay.html?farm='+encodeURIComponent(farm.id)+'&year='+encodeURIComponent(record.season_year);fieldValue.append(link);}else fieldValue.textContent=__avt("Tarla kaydı bulunamadı");
  field.append(fieldValue);values.append(field);metric(values,__avt("Uygulama Tarihi"),date(record.operation_date));if(!amountBasedItem(item))metric(values,__avt("Kullanılan Miktar"),(lot?originalQuantity(lot,allocated):fmt(record.quantity||record.inventory_quantity)+' '+I.t(record.quantity_unit||item.base_unit)));metric(values,__avt("Uygulama Tutarı"),shownTotal===null?__avt("Maliyet bilgisi eksik"):money(shownTotal));
  const a=el('a',__avt("Uygulama Kaydını Aç →"));a.href='uretim-kayitlari.html?edit='+encodeURIComponent(record.id);
  row.append(values,el('p',(operationLabels[record.operation_type]||__avt("Uygulama"))+' · '+record.season_year+__avt(" sezonu")+(record.notes?' · '+record.notes:'')),a);uses.append(row);
 });
 if(!totals.uses.length)uses.append(el('p',__avt("Bu ürün henüz bir tarlada kullanılmadı."),'payment-help'));
 return uses;
}
function purchaseHistory(receipts,item){
 const history=el('details',undefined,'stock-receipts');history.append(el('summary',__avt("Masraf Kayıtları · ")+receipts.length+__avt(" kayıt")));
 receipts.slice().sort((a,b)=>b.purchase_date.localeCompare(a.purchase_date)||b.id.localeCompare(a.id)).forEach(p=>{
  const row=el('article',undefined,'stock-receipt'),b=el('b',p.supplier||__avt("Bayi belirtilmemiş"));
  row.append(b,el('p',__avt("Masraf Tarihi: ")+date(p.purchase_date)),el('p',amountBasedItem(item)?__avt('Tutar bazında tarlalara paylaştırılır.'):fmt(p.purchased_quantity)+' '+I.t(p.purchased_unit)+(p.package_quantity?' × '+fmt(p.package_quantity)+' '+p.package_unit:'')+' · '+fmt(p.quantity)+' '+(item?.base_unit||'')),el('p',__avt("Masraf Tutarı: ")+money(p.total_cost)));
  if(p.notes)row.append(el('p',p.notes));const a=el('a',__avt("Masraf Kaydını Aç →"));a.href='alisveris-stok.html?edit='+encodeURIComponent(p.id)+'#alisveris-ekle';row.append(a);history.append(row);
 });return history;
}
function originalQuantity(p,base){const value=displayPurchaseQuantity(p,base);return value===null?'—':fmt(value)+' '+I.t(p.purchased_unit)+(p.package_quantity?' ('+fmt(p.package_quantity)+' '+I.t(p.package_unit)+')':'');}
function unitTotals(lots,key){const grouped=new Map();for(const lot of lots){const unit=lot.purchased_unit+'|'+(lot.package_quantity||'')+'|'+(lot.package_unit||'');const row=grouped.get(unit)||{lot,value:0};row.value+=Number(lot[key]||0);grouped.set(unit,row);}return [...grouped.values()].map(({lot,value})=>originalQuantity(lot,value)).join(' · ')||'—';}
function purchaseUnitLabel(p){return I.t(p.purchased_unit)+(p.package_quantity?' ('+fmt(p.package_quantity)+' '+I.t(p.package_unit)+')':'');}
function purchaseUnitPrice(p){const quantity=Number(p.purchased_quantity);return quantity>0?money(Number(p.total_cost)/quantity)+'/'+purchaseUnitLabel(p):'—';}
function productPurchaseSummary(lots){
 const groups=new Map();let cost=0;
 for(const lot of lots){const key=lot.purchased_unit+'|'+(lot.package_quantity||'')+'|'+(lot.package_unit||''),g=groups.get(key)||{lot,quantity:0,cost:0};g.quantity+=Number(lot.purchased_quantity);g.cost+=Math.round(Number(lot.total_cost)*100);cost+=Math.round(Number(lot.total_cost)*100);groups.set(key,g);}
 return {cost:cost/100,quantities:[...groups.values()].map(g=>fmt(g.quantity)+' '+purchaseUnitLabel(g.lot)).join(' · '),prices:[...groups.values()].map(g=>g.quantity>0?money(g.cost/100/g.quantity)+'/'+purchaseUnitLabel(g.lot):'—').join(' · '),mixed:groups.size>1};
}
function lotList(lots,item){
 const list=el('div',undefined,'stock-lots');
 lots.slice().sort((a,b)=>a.purchase_date.localeCompare(b.purchase_date)||a.id.localeCompare(b.id)).forEach(lot=>{
  const detail=el('details',undefined,'stock-lot'),summary=el('summary');
  const values=[['Alım Tarihi',date(lot.purchase_date)],['Alış Fiyatı',purchaseUnitPrice(lot)],['Alım Miktarı',originalQuantity(lot,lot.quantity)],['Toplam Tutar',money(lot.total_cost)],['Kullanılan Miktar',originalQuantity(lot,lot.used)],['Stok Miktarı',originalQuantity(lot,lot.remaining)]];
  if(lot.expiry_date)values.push(['Son Kull. Tarihi',date(lot.expiry_date)]);
  const remainingValue=lot.quantity>0?Number(lot.total_cost)*Math.max(0,Number(lot.remaining))/Number(lot.quantity):0;
  values.push(['Stok Tutarı',money(remainingValue)]);
  if(lots.length===1)summary.className='stock-single-purchase';
  summary.append(quantityRow(values),el('p','Bayi: '+(lot.supplier||'Belirtilmemiş'),'stock-lot-supplier'));
  detail.append(summary);
  if(lot.legacyUsed>0)detail.append(el('p','Eski kayıtlarda alım seçimi tutulmadığından '+originalQuantity(lot,lot.legacyUsed)+' kullanım ilk alımdan başlayarak dağıtılmıştır.','stock-lot-note'));
  const uses=lot.uses.map(x=>({...x.record,lot_quantity:x.quantity}));
  detail.append(applicationRows({uses},item,lot));const edit=el('a','Masraf Kaydını Aç →','inventory-button');edit.href='alisveris-stok.html?edit='+encodeURIComponent(lot.id);detail.append(edit);list.append(detail);
 });return list;
}
function purchaseTotalsRow(lots){
 const totals=productPurchaseSummary(lots),section=el('section',undefined,'stock-purchase-totals');
 const remainingValue=lots.reduce((sum,lot)=>sum+(lot.quantity>0?Number(lot.total_cost)*Math.max(0,Number(lot.remaining))/Number(lot.quantity):0),0);
  section.append(el('h4','Ürün Toplamı'),quantityRow([['Toplam Miktar',totals.quantities],['Stok Miktarı',unitTotals(lots,'remaining')],['Ortalama Fiyat',totals.prices],['Toplam Tutar',money(totals.cost)],['Stok Tutarı',money(remainingValue)]]));
 if(totals.mixed)section.append(el('p','Farklı birim ve ambalajların miktarları ve ortalama fiyatları ayrı hesaplanır.','stock-lot-note'));
 return section;
}

function syncLossFields(){
 const productSelect=$('#stock-loss-product'),unitSelect=$('#stock-loss-unit'),item=items.find(i=>i.id===productSelect.value),available=$('#stock-loss-available'),submit=$('#stock-loss-submit');
 const canEdit=Boolean(session&&ready);
 ['#stock-loss-date','#stock-loss-product','#stock-loss-quantity','#stock-loss-unit','#stock-loss-reason'].forEach(selector=>$(selector).disabled=!canEdit);
 if(item){
  if(unitSelect.dataset.itemId!==item.id){
   const prior=unitSelect.value;unitSelect.replaceChildren(new Option(__avt("Birim seç"),""));
   compatibleUnits(item.base_unit).forEach(unit=>unitSelect.add(new Option(I.t(unit),unit)));
   unitSelect.value=compatibleUnits(item.base_unit).includes(prior)?prior:item.base_unit;unitSelect.dataset.itemId=item.id;
  }
  unitSelect.disabled=!canEdit;
  const shownUnit=unitSelect.value||item.base_unit,factor=units[shownUnit]?.[1]||1;available.textContent=__avt("Mevcut stok: ")+fmt(Number(item.stock_quantity)/factor)+' '+I.t(shownUnit);
 }else{
  unitSelect.replaceChildren(new Option(__avt("Önce ürün seç"),""));unitSelect.value="";unitSelect.dataset.itemId="";
  unitSelect.disabled=true;available.textContent=__avt("Stoktan düşmek için önce ürünü seç.");
 }
 const quantity=parseNumberInput($('#stock-loss-quantity').value),quantityUnit=unitSelect.value,base=converted(quantity,quantityUnit);
 const valid=canEdit&&item&&quantity>0&&base>0&&base<=Number(item.stock_quantity)+0.000001&&Boolean($('#stock-loss-date').value)&&Boolean($('#stock-loss-reason').value.trim());
 submit.disabled=!valid||saving;
}
function renderLossProducts(){
 const select=$('#stock-loss-product'),selected=select.value;
 select.replaceChildren(new Option(__avt("Ürün seç"),""));
 const available=items.filter(item=>Number(item.stock_quantity)>0).sort((a,b)=>a.name.localeCompare(b.name,'tr'));
 available.forEach(item=>select.add(new Option(itemLabel(item)+' · '+fmt(item.stock_quantity)+' '+I.t(item.base_unit),item.id)));
 select.value=available.some(item=>item.id===selected)?selected:"";
 syncLossFields();
}
function renderLossHistory(){
 const list=$('#stock-loss-list'),empty=$('#stock-loss-empty');list.replaceChildren();
 const rows=losses.slice().sort((a,b)=>b.adjustment_date.localeCompare(a.adjustment_date)||String(b.created_at||'').localeCompare(String(a.created_at||'')));
 empty.hidden=rows.length>0;
 rows.forEach(record=>{
  const item=items.find(candidate=>candidate.id===record.item_id),row=el('article',undefined,'stock-loss-entry'),top=el('div',undefined,'stock-loss-entry-top');
  top.append(el('strong',itemLabel(item||{name:__avt("Ürün bulunamadı")})),el('b',fmt(record.quantity)+' '+I.t(record.quantity_unit)));
  row.append(top,el('time',date(record.adjustment_date)),el('p',record.reason));list.append(row);
 });
}
function renderLossSection(){renderLossProducts();renderLossHistory();}
function lossHistoryFor(item){
 const rows=losses.filter(record=>record.item_id===item.id).sort((a,b)=>b.adjustment_date.localeCompare(a.adjustment_date)||String(b.created_at||'').localeCompare(String(a.created_at||'')));
 const list=el('div',undefined,'stock-loss-detail-list');
 if(!rows.length){list.append(el('p',__avt("Bu ürün için stoktan düşme kaydı yok."),'payment-help'));return list;}
 rows.forEach(record=>{const row=el('article',undefined,'stock-loss-detail');row.append(el('b',date(record.adjustment_date)+' · '+fmt(record.quantity)+' '+I.t(record.quantity_unit)),el('p',record.reason));list.append(row);});
 return list;
}
function renderProducts(tracked,query){
 const list=$('#stock-list');list.replaceChildren();
 const selected=tracked.filter(i=>normalize(categoryLabel(i.category)+' '+itemLabel(i)+' '+dealers(purchases.filter(p=>p.item_id===i.id)).join(' ')).includes(query));
 const categoryNodes=new Map();
 selected.sort((a,b)=>Object.keys(expenseCategories).indexOf(a.category)-Object.keys(expenseCategories).indexOf(b.category)||a.name.localeCompare(b.name,'tr'));
 selected.forEach(item=>{
  if(!categoryNodes.has(item.category)){
   const section=el('section',undefined,'stock-category'),head=el('div',undefined,'stock-category-head'),grid=el('div',undefined,'stock-category-grid');head.append(el('h3',categoryLabel(item.category)),el('span',selected.filter(i=>i.category===item.category).length+__avt(" kayıt")));section.append(head);
   if(categoryKind(item.category)==='service')section.append(el('p',__avt("Bu bölümde fiziksel stok yerine tarlalara dağıtılan ve henüz dağıtılmamış gider miktarı gösterilir."),'stock-category-note'));
   section.append(grid);list.append(section);categoryNodes.set(item.category,grid);
  }
  const lots=inventoryLots(purchases.filter(p=>p.item_id===item.id),operations,{adjustments:losses.filter(r=>r.item_id===item.id)}),totals=totalsFor(item,purchases,operations),card=el('article',undefined,'stock-product'),head=el('div',undefined,'stock-row-heading'),title=el('div'),isOpen=expanded.has(item.id),bodyId='stock-product-detail-'+item.id;
  card.id='stok-'+item.id;
  const body=el('div',undefined,'stock-product-body');body.id=bodyId;body.hidden=!isOpen;
  const heading=el('h3'),b=nameButton(item.name,isOpen,bodyId,()=>{const open=body.hidden;body.hidden=!open;b.setAttribute('aria-expanded',String(open));if(open)expanded.add(item.id);else expanded.delete(item.id);});heading.append(b);title.append(heading,el('p',item.brand||__avt("Firma belirtilmemiş")));head.append(title);
  const sellers=el('div',undefined,'stock-row-dealers');sellers.append(el('span',__avt("Bayi: ")));
  const names=dealers(totals.receipts);if(!names.length)sellers.append(document.createTextNode(__avt("Bayi kaydı bulunamadı")));
  names.forEach(name=>sellers.append(el('span',name)));
  const service=categoryKind(item.category)==='service'||item.category==='fuel'&&item.base_unit==='adet',amountBased=service&&totals.purchased>0&&Math.abs(totals.cost/totals.purchased-1)<1e-8;
  const amountOrQuantity=(value,key)=>amountBased?money(value):lots.length?unitTotals(lots,key):fmt(value)+' '+I.t(item.base_unit);
  const numbers=quantityRow([[amountBased?__avt("Kaydedilen Tutar"):service?__avt("Kaydedilen Miktar"):__avt("Alınan Miktar"),amountOrQuantity(totals.purchased,'quantity')],[service?__avt("Tarlalara Dağıtılan"):__avt("Kullanılan Miktar"),amountOrQuantity(totals.used,'used')],[amountBased?__avt("Dağıtılmamış Tutar"):service?__avt("Dağıtılmamış Miktar"):__avt("Kalan Miktar"),amountOrQuantity(totals.remaining,'remaining')]]);
  const summary=el('div',undefined,'stock-row-summary');summary.append(head);
  if(!service&&lots.length){summary.append(lotList(lots,item));if(lots.length>1)summary.append(purchaseTotalsRow(lots));}
  else{head.append(detailTotal(__avt("Toplam Maliyet"),money(totals.cost)));summary.append(numbers,sellers);}
  body.append(el('h4',__avt("Tarla Kullanımları · ")+totals.uses.length+__avt(" uygulama")),applicationRows(totals,item));body.append(el('h4',__avt("Stoktan Düşme Kayıtları")),lossHistoryFor(item));if(service)body.append(purchaseHistory(totals.receipts,item));card.append(summary,body);categoryNodes.get(item.category).append(card);
 });
 if(ready&&tracked.length&&!selected.length)list.append(el('p',__avt("Aramana uygun ürün, firma veya bayi bulunamadı."),'inventory-empty'));
}
function stockSnapshot(){
 const lots=inventoryLots(purchases,operations,{adjustments:losses}),totalExpense=purchases.reduce((sum,row)=>sum+Number(row.total_cost||0),0),totalStockValue=stockValuation(lots,items),physical=item=>item&&categoryKind(item.category)!=='service'&&!(item.category==='fuel'&&item.base_unit==='adet');
 const lossValue=lots.reduce((sum,lot)=>{const item=items.find(candidate=>candidate.id===lot.item_id);if(!physical(item)||!(Number(lot.quantity)>0))return sum;const unitCost=Number(lot.total_cost||0)/Number(lot.quantity);return sum+lot.losses.reduce((part,loss)=>part+Number(loss.quantity||0)*unitCost,0);},0);
 const quantityByUnit=new Map();
 losses.forEach(record=>{const item=items.find(candidate=>candidate.id===record.item_id),unit=item?.base_unit||record.quantity_unit,quantity=Number(record.stock_quantity||0);if(quantity>0)quantityByUnit.set(unit,(quantityByUnit.get(unit)||0)+quantity);});
 const lostQuantity=[...quantityByUnit].map(([unit,quantity])=>fmt(quantity)+' '+I.t(unit)).join(' · ')||'0';
 return {lots,totalExpense,totalStockValue,lossValue,lostQuantity,stockShare:totalExpense>0?totalStockValue/totalExpense*100:0,lossShare:totalExpense>0?lossValue/totalExpense*100:0,physical};
}
function percent(value){return Number(value||0).toLocaleString(I.locale,{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
function renderStockMetrics(){
 const snapshot=stockSnapshot();
 $('#stock-total-value').textContent=ready?money(snapshot.totalStockValue):'—';
 $('#stock-writeoff-quantity').textContent=ready?snapshot.lostQuantity:'—';
 $('#stock-total-share').textContent=__avt("Toplam masrafa oranı: ")+(ready?percent(snapshot.stockShare):'—');
 $('#stock-writeoff-share').textContent=__avt("Toplam masrafa oranı: ")+(ready?percent(snapshot.lossShare):'—');
 $('#stock-management-advice-toggle').disabled=!session||!ready;
}
function adviceCard(title,copy){
 const card=el('article',undefined,'stock-advice-card');card.append(el('h4',title),el('p',copy));return card;
}
function renderStockAdvice(){
 const list=$('#stock-management-advice-list');list.replaceChildren();
 if(!session){list.append(adviceCard(__avt("Giriş gerekli"),__avt("Stok tavsiyelerini görmek için hesabına giriş yap.")));return;}
 if(!ready){list.append(adviceCard(__avt("Stok verileri yükleniyor"),__avt("Tavsiyeler stok kayıtların yüklendikten sonra hazırlanır.")));return;}
 const snapshot=stockSnapshot(),tracked=trackItems();
 if(!purchases.length){list.append(adviceCard(__avt("Henüz alım kaydı yok"),__avt("Ürün alımlarını kaydettikçe kalan stok, kullanım ve kayıp durumuna göre öneriler burada oluşur.")));return;}
 let count=0;
 const add=(title,copy)=>{list.append(adviceCard(title,copy));count++;};
 const unused=items.filter(item=>Number(item.stock_quantity)>0&&!operations.some(operation=>operation.inventory_item_id===item.id&&Number(operation.inventory_quantity||0)>0));
 if(unused.length){
  const names=unused.slice(0,4).map(item=>item.name+' ('+fmt(item.stock_quantity)+' '+I.t(item.base_unit)+')').join(', ');
  add(__avt("Kullanılmamış stokları kontrol et"),__avt("Yeni alım yapmadan önce elindeki ve henüz uygulamalarda kullanılmamış stokları kontrol et: ")+names+(unused.length>4?' · '+(unused.length-4)+__avt(" ürün daha"):'.')+__avt(" Saklama koşullarını ve ürünlerin kullanılabilirliğini de gözden geçir."));
 }
 if(snapshot.stockShare>=20){
  add(__avt("Stokta bağlı tutarı azalt"),__avt("Kalan stokların alım değeri toplam masrafın ")+percent(snapshot.stockShare)+__avt(" kadar. Yeni alımları mevcut miktar ve planlanan uygulamalarla karşılaştır; aynı üründen gereğinden fazla alım yapmamaya çalış."));
 }else if(snapshot.totalStockValue>0){
  add(__avt("Alımları uygulama planına göre yap"),__avt("Kalan stok değeri toplam masrafın ")+percent(snapshot.stockShare)+__avt(" kadar. Sezon içi uygulama planına göre ihtiyaç oldukça alım yapmak, elde bekleyen ürün miktarını sınırlamaya yardımcı olur."));
 }
 if(snapshot.lossValue>0){
  add(__avt("Kayıp nedenlerini azalt"),__avt("Stoktan düşülen ürünlerin alım değeri ")+money(snapshot.lossValue)+__avt(" (" )+percent(snapshot.lossShare)+__avt(" toplam masraf). Kayıtlı nedenleri gözden geçir; ürünleri uygun ambalajda, kuru ve güvenli koşullarda saklayıp stok sayımını düzenli yap."));
 }else if(losses.length===0){
  add(__avt("Stok kayıplarını kayıt altında tut"),__avt("Bozulan, dökülen veya zarar gören ürünleri tarih ve nedeni ile kaydet. Böylece kayıpların hangi ürünlerde yoğunlaştığını takip edebilirsin."));
 }
 const low=items.filter(item=>{
  const bought=purchases.filter(row=>row.item_id===item.id).reduce((sum,row)=>sum+Number(row.quantity||0),0);
  const used=operations.filter(row=>row.inventory_item_id===item.id).reduce((sum,row)=>sum+Number(row.inventory_quantity||0),0);
  return bought>0&&used>0&&Number(item.stock_quantity)/bought<=.15&&Number(item.stock_quantity)>0;
 });
 if(low.length)add(__avt("Azalan stokları önceden planla"),__avt("Stok seviyesi alınan miktarın %15'inin altına düşen ürünler: ")+low.slice(0,4).map(item=>item.name+' ('+fmt(item.stock_quantity)+' '+I.t(item.base_unit)+')').join(', ')+'. '+__avt("Yaklaşan uygulamalardan önce yeterli miktar olup olmadığını kontrol et."));
 const repeated=items.filter(item=>purchases.filter(row=>row.item_id===item.id).length>=3&&Number(item.stock_quantity)>0);
 if(repeated.length)add(__avt("Tekrarlayan alımları karşılaştır"),__avt("Birden fazla kez alım yapılan ürünlerde alım tarihlerini, birim fiyatı ve kalan miktarı birlikte incele: ")+repeated.slice(0,4).map(item=>item.name).join(', ')+'. '+__avt("Bu kontrol gereksiz tekrar alımlarını azaltabilir."));
 if(!count)add(__avt("Stok durumu dengeli görünüyor"),__avt("Kayıtlı alım, kullanım ve stoktan düşme verilerinde öne çıkan bir risk görünmüyor. Yeni kayıtlar geldikçe öneriler yenilenir."));
 if(!tracked.length)list.append(adviceCard(__avt("Ürün kaydı bulunamadı"),__avt("Stok önerileri için önce bir ürün alım kaydı ekle.")));
}
function expiryRiskRows(){
 const todayValue=today(),now=new Date(todayValue+'T12:00:00'),limit=new Date(now);limit.setMonth(limit.getMonth()+3);
 const cutoff=limit.toISOString().slice(0,10),lots=inventoryLots(purchases,operations,{adjustments:losses});
 return lots.filter(lot=>lot.expiry_date&&String(lot.expiry_date)<=cutoff&&Number(lot.remaining)>0)
  .map(lot=>({purchase:lot,item:items.find(i=>i.id===lot.item_id),remaining:Number(lot.remaining)}))
  .filter(row=>row.item&&row.remaining>0)
  .sort((a,b)=>String(a.purchase.expiry_date).localeCompare(String(b.purchase.expiry_date)));
}
function renderExpiryRisks(){
 const rows=expiryRiskRows(),button=$('#stock-risk-toggle'),panel=$('#stock-risk-panel'),list=$('#stock-risk-list');
 button.disabled=!session||!ready;button.classList.toggle('is-risk',ready&&rows.length>0);
 button.setAttribute('aria-label',rows.length?__avt("Riskli Ürünler")+' · '+rows.length:__avt("Riskli Ürünler"));
 list.replaceChildren();
 if(!session){list.append(el('p',__avt("Riskli ürünleri görmek için hesabına giriş yap."),'stock-risk-empty'));return;}
 if(!ready){list.append(el('p',__avt("Stok verileri yükleniyor"),'stock-risk-empty'));return;}
 if(!rows.length){list.append(el('p',__avt("Üç ay içinde son kullanma tarihi dolacak, stokta bulunan ürün yok."),'stock-risk-empty'));return;}
 rows.forEach(({purchase,item,remaining})=>{
  const row=el('article',undefined,'stock-risk-item'),expiry=String(purchase.expiry_date),expired=expiry<today();
  row.append(el('strong',itemLabel(item)),el('span',expired?__avt("Süresi dolmuş"):__avt("Son kullanma tarihi yaklaşıyor"),expired?'stock-risk-expired':'stock-risk-soon'),el('p',__avt("Son Kullanma Tarihi: ")+date(expiry)),el('p',__avt("Stok Miktarı: ")+originalQuantity(purchase,remaining)));
  list.append(row);
 });
}
function render(){
 renderStockMetrics();
 const tracked=trackItems(),query=normalize($('#inventory-search').value);
 renderProducts(tracked,query);renderLossSection();try{renderExpiryRisks();}catch(error){console.error('Riskli ürünler bölümü yüklenemedi.',error);const riskButton=$('#stock-risk-toggle');riskButton.disabled=true;riskButton.classList.remove('is-risk');}if(!$('#stock-management-advice').hidden)renderStockAdvice();
 $('#stock-empty').hidden=!ready||tracked.length>0;
 renderUnlinked();
}

function renderUnlinked(){
 const rows=operations.filter(r=>!r.inventory_item_id&&!serviceTypes.has(r.operation_type)),section=$('#unlinked-section'),list=$('#unlinked-list');section.hidden=!rows.length;list.replaceChildren();
 rows.slice().sort((a,b)=>b.operation_date.localeCompare(a.operation_date)).forEach(r=>{
  const row=el('div',undefined,'stock-row'),info=el('div'),farm=farms.find(f=>f.id===r.farm_id);info.append(el('h4',(farm?.name||__avt("Tarla"))+' · '+(r.product||operationLabels[r.operation_type])),el('p',r.notes||operationLabels[r.operation_type]),el('small',date(r.operation_date)));
  row.append(info,el('div',r.quantity?fmt(r.quantity)+' '+(r.quantity_unit||''):__avt("Miktar eksik"),'row-quantity'));
  const actions=el('div',undefined,'stock-row-actions');
  if(r.cost_basis==='field_total'&&r.quantity>0&&units[r.quantity_unit]){
   const select=el('select');select.setAttribute('aria-label',(farm?.name||__avt("Tarla"))+' '+r.product+__avt(" için stok ürünü"));select.add(new Option(__avt("Stok ürününü seç"),''));items.filter(i=>i.base_unit===units[r.quantity_unit][0]).forEach(i=>select.add(new Option(itemLabel(i)+__avt(" · kalan ")+fmt(i.stock_quantity)+' '+i.base_unit,i.id)));
   select.value=unlinkedChoices.get(r.id)||'';select.addEventListener('change',()=>unlinkedChoices.set(r.id,select.value));
   const save=el('button',__avt("Stokla Eşleştir"),'inventory-button');save.type='button';save.addEventListener('click',async()=>{
    if(saving||!session)return;if(!select.value){message(__avt("Önce kullanımın ait olduğu stok ürününü seç."),true);return;}saving=true;save.disabled=true;
    try{const {error}=await client.from('farmer_operations').update({inventory_item_id:select.value}).eq('id',r.id).eq('user_id',session.user.id).select('id').single();if(error)throw error;unlinkedChoices.delete(r.id);await refresh();message(__avt("Uygulama stokla eşleştirildi. Kalan miktar güncellendi."));}
    catch(error){message(stockError(error),true);}finally{saving=false;save.disabled=false;}
   });actions.append(select,save);
  }else info.append(el('p',__avt("Kaydı açıp kullanılan toplam miktarı ve birimini kontrol et.")));
  const a=el('a',__avt("Uygulama Kaydını Aç"),'inventory-button');a.href='uretim-kayitlari.html?edit='+encodeURIComponent(r.id);actions.append(a);row.append(actions);list.append(row);
 });
}
async function refresh(){
 if(!session||!client)return;if(loading){queued=true;return;}loading=true;const run=generation,uid=session.user.id;$('#inventory-refresh').disabled=true;
 try{
  const [stock,ops,fields,stockLosses]=await Promise.all([loadInventory(client,uid),readAll(client,'farmer_operations',uid),readAll(client,'farmer_farms',uid,'*,farmer_seasons(*)'),readAll(client,'farmer_inventory_adjustments',uid)]);
  if(run!==generation||session?.user.id!==uid)return;items=stock.items;purchases=stock.purchases;operations=ops;farms=fields;losses=stockLosses;ready=true;render();message(__avt("Güncel stok · ")+new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'}));
 }catch(error){if(run===generation){ready=false;message(__avt("Stok bilgileri yenilenemedi. ")+stockError(error),true);}}
 finally{loading=false;$('#inventory-refresh').disabled=false;if(queued){queued=false;refresh();}}
}
function account(next){
 generation++;if(channel){client.removeChannel(channel);channel=null;}session=next;items=[];purchases=[];operations=[];farms=[];losses=[];ready=false;expanded.clear();unlinkedChoices.clear();$('#stock-list').replaceChildren();$('#unlinked-list').replaceChildren();$('#unlinked-section').hidden=true;$('#stock-empty').hidden=true;$('#inventory-search').value='';$('#inventory-auth').hidden=Boolean(session);$('#stock-total-value').textContent='—';$('#stock-writeoff-quantity').textContent='—';$('#stock-total-share').textContent='—';$('#stock-writeoff-share').textContent='—';$('#stock-management-advice-toggle').disabled=true;$('#stock-risk-toggle').disabled=true;$('#stock-risk-toggle').classList.remove('is-risk');$('#stock-risk-panel').hidden=true;$('#stock-risk-toggle').setAttribute('aria-expanded','false');$('#stock-management-advice').hidden=true;$('#stock-management-advice-toggle').setAttribute('aria-expanded','false');$('#stock-loss-form').reset();$('#stock-loss-content').hidden=true;$('#stock-loss-toggle').setAttribute('aria-expanded','false');$('#stock-loss-date').value=today();$('#stock-loss-unit').dataset.itemId="";renderLossSection();
 if(!session){message(__avt("Stoklarını görmek için hesabına giriş yap."));return;}
 message(__avt("Stokların yükleniyor…"));refresh();channel=client.channel('stock-'+session.user.id);['farmer_inventory_items','farmer_inventory_purchases','farmer_operations','farmer_inventory_adjustments','farmer_farms','farmer_seasons'].forEach(table=>channel.on('postgres_changes',{event:'*',schema:'public',table,filter:'user_id=eq.'+session.user.id},()=>{if(!saving)refresh();}));channel.subscribe();
}
$('#stock-risk-toggle').addEventListener('click',()=>{
 const panel=$('#stock-risk-panel'),open=panel.hidden;panel.hidden=!open;$('#stock-risk-toggle').setAttribute('aria-expanded',String(open));if(open){try{renderExpiryRisks();}catch(error){console.error('Riskli ürünler bölümü yüklenemedi.',error);panel.hidden=true;$('#stock-risk-toggle').setAttribute('aria-expanded','false');message(__avt('Riskli ürünler görüntülenemedi. Stok bilgilerin yüklenmeye devam ediyor.'),true);}}
});
$('#stock-risk-close').addEventListener('click',()=>{$('#stock-risk-panel').hidden=true;$('#stock-risk-toggle').setAttribute('aria-expanded','false');});
$('#stock-management-advice-toggle').addEventListener('click',()=>{
 const panel=$('#stock-management-advice'),open=panel.hidden;
 panel.hidden=!open;$('#stock-management-advice-toggle').setAttribute('aria-expanded',String(open));
 if(open)renderStockAdvice();
});
$('#stock-management-advice-close').addEventListener('click',()=>{
 $('#stock-management-advice').hidden=true;$('#stock-management-advice-toggle').setAttribute('aria-expanded','false');
});
$('#stock-loss-product').addEventListener('change',syncLossFields);
['#stock-loss-date','#stock-loss-quantity','#stock-loss-unit','#stock-loss-reason'].forEach(selector=>$(selector).addEventListener('input',syncLossFields));
$('#stock-loss-unit').addEventListener('change',syncLossFields);
$('#stock-loss-toggle').addEventListener('click',()=>{
 const content=$('#stock-loss-content'),open=content.hidden;
 content.hidden=!open;$('#stock-loss-toggle').setAttribute('aria-expanded',String(open));
 if(open)$('#stock-loss-date').focus();
});
$('#stock-loss-form').addEventListener('submit',async event=>{
 event.preventDefault();if(saving||!client||!session||!ready)return;
 const item=items.find(entry=>entry.id===$('#stock-loss-product').value),quantity=parseNumberInput($('#stock-loss-quantity').value),unit=$('#stock-loss-unit').value,amount=converted(quantity,unit);
 if(!item||!(quantity>0&&amount>0)){message(__avt("Ürün, miktar ve birimi kontrol et."),true);return;}
 if(amount>Number(item.stock_quantity)+0.000001){message(__avt("Girilen miktar mevcut stoktan fazla."),true);return;}
 const payload={user_id:session.user.id,item_id:item.id,adjustment_date:$('#stock-loss-date').value,quantity,quantity_unit:unit,reason:$('#stock-loss-reason').value.trim()};
 saving=true;syncLossFields();message(__avt("Stoktan düşme kaydediliyor…"));
 try{
  const {error}=await client.from('farmer_inventory_adjustments').insert(payload);
  if(error)throw error;
  $('#stock-loss-form').reset();$('#stock-loss-date').value=today();$('#stock-loss-unit').dataset.itemId="";
  await refresh();message(__avt("Stoktan düşme kaydedildi. Stok miktarı güncellendi."));
 }catch(error){message(stockError(error),true);}
 finally{saving=false;syncLossFields();}
});
$('#stock-loss-date').value=today();
$('#inventory-search').addEventListener('input',()=>{if(ready)render();});$('#inventory-refresh').addEventListener('click',refresh);
window.addEventListener('focus',()=>{if(session&&!saving)refresh();});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session&&!saving)refresh();});setInterval(()=>{if(!document.hidden&&session&&!saving)refresh();},30000);
if(cfg.url&&cfg.publishableKey){client=(regionalClient||createClient(cfg.url,cfg.publishableKey));const {data,error}=await client.auth.getSession();if(error){$('#inventory-auth').hidden=false;message(__avt("Oturum alınamadı. Lütfen tekrar giriş yap."),true);}else account(data.session);client.auth.onAuthStateChange((event,next)=>{if(['SIGNED_IN','SIGNED_OUT'].includes(event)&&next?.user.id!==session?.user.id)setTimeout(()=>account(next),0);});}
else message(__avt("Kayıt servisi henüz yapılandırılmadı."),true);
