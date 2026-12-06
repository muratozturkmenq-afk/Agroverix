import {validDueDate,dueDateStatus} from './due-date-model.js?v=account-due-v1';
import {t,locale,areaDisplay,areaStored,perAreaDisplay,perAreaStored} from './regional-format.js?v=international-v1';
const I=window.AgroIntl;
const __avt=s=>I.t(s);
import {bindNumberInput,parseNumberInput,setNumberInputValue} from './number-input.js?v=international-v1';
import {money,today,stockError,fmt} from './inventory-data.js?v=currency-symbol-v1';
import {normalizeSupplier,categoryLabel} from './expense-categories.js?v=international-v1';


import {seasonPurchases} from './season-scope.js?v=season-scope-v1';
const $=s=>document.querySelector(s),cents=value=>Math.round(Number(value||0)*100);
const date=value=>new Date(value+'T12:00:00').toLocaleDateString(I.locale);
function el(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
function button(text,action){const b=el('button',text,'inventory-button');b.type='button';b.addEventListener('click',action);return b;}
function message(text,error=false){$('#payment-status').textContent=text;$('#payment-status').classList.toggle('is-error',error);}
export function createPaymentLedger({getClient,refresh,getSaving,setSaving,onEditPurchase,onShowPayment=()=>{}}){
 let seasonYear=null,session=null,purchases=[],items=[],payments=[],available=false,requestId=crypto.randomUUID(),editing=null,planned=null,planEditing=null,scheduledPayments=[],schedulesReady=false;
 const form=$('#payment-form'),select=$('#payment-purchase'),detailSelect=$('#supplier-detail-filter');
 bindNumberInput($('#payment-amount'),{maximumFractionDigits:2});$('#payment-date').value=today();
 const name=p=>{const item=items.find(i=>i.id===p.item_id);return item?item.name+(item.brand?' · '+item.brand:''):__avt("Masraf");};
 const debt=p=>Math.max(0,cents(p.total_cost)-cents(p.paid_total))/100;
 function suppliers(rows=purchases){
  const groups=new Map();rows.forEach(p=>{const key=normalizeSupplier(p.supplier),g=groups.get(key)||{key,name:p.supplier,rows:[],total:0,paid:0};g.rows.push(p);g.total+=cents(p.total_cost);g.paid+=cents(p.paid_total);groups.set(key,g);});
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'tr'));
 }
 function selected(){return suppliers().find(g=>g.key===select.value);}
 function options(preferred){
  const previous=preferred??select.value,detailPrevious=detailSelect.value,groups=suppliers(),detailGroups=suppliers(seasonPurchases(purchases,seasonYear));
  select.replaceChildren(new Option(groups.length?__avt("Bayi/firma seç"):__avt("Önce masraf kaydet"),''));
  groups.forEach(g=>select.add(new Option(g.name+__avt(" · Kalan ")+money((g.total-g.paid)/100),g.key)));
  if(groups.some(g=>g.key===previous))select.value=previous;
  detailSelect.replaceChildren(new Option(detailGroups.length?__avt("Bayi seç"):__avt("Bu sezonda bayi yok"),''));
  detailGroups.forEach(g=>detailSelect.add(new Option(g.name,g.key)));
  if(detailGroups.some(g=>g.key===detailPrevious))detailSelect.value=detailPrevious;
  select.disabled=Boolean(editing||planned||planEditing);detailSelect.disabled=!available||!detailGroups.length;
 }
 function reset(preferred=''){
  form.reset();editing=null;planned=null;planEditing=null;$('#payment-method').value='cash';$('#payment-id').value='';requestId=crypto.randomUUID();$('#payment-date').value=today();
  $('#payment-title').textContent=__avt("Ödeme Ekle");$('#payment-save').textContent=__avt("Ödemeyi Kaydet →");$('#payment-cancel').hidden=true;options(preferred);paymentMethod();
 }
 function paymentMethod(){
  const deferred=$('#payment-method').value==='deferred';
  $('#payment-method').disabled=Boolean(editing||planned||planEditing);
  $('#payment-amount').readOnly=Boolean(planned);
  $('#payment-amount-label').textContent=__avt(deferred?'Vadeli Ödeme Tutarı (₺) ':'Ödenen Tutar (₺) ');
  $('#payment-date-label').textContent=deferred?'Vade Tarihi ':'Ödeme Tarihi ';
  $('#payment-date').min='2000-01-01';$('#payment-date').max=deferred?'2200-12-31':today();
  $('#payment-save').textContent=deferred?(planEditing?'Vadeyi Güncelle →':'Vadeli Ödemeyi Kaydet →'):planned?'Ödemeyi Tamamla →':editing?'Değişiklikleri Kaydet →':'Ödemeyi Kaydet →';
  $('#payment-method-hint').textContent=deferred?'Tutar ve vade tarihi kaydedilir; henüz ödeme yapılmadığı için borçtan düşmez.':planned?'Bu ödeme kaydedildiğinde planlanan tutar borçtan düşer.':__avt("Nakit ödeme kaydedildiğinde kalan borç hemen düşer.");
 }
 $('#payment-method').addEventListener('change',()=>{
  if(editing||planned||planEditing)return;requestId=crypto.randomUUID();
  $('#payment-date').value=$('#payment-method').value==='deferred'?'':today();paymentMethod();message('');
 });
 const isPaid=plan=>payments.some(p=>p.payment_group_id===plan.id);
 function scopedPlans(){return scheduledPayments.filter(p=>String(p.season_year)===String(seasonYear)&&(!select.value||normalizeSupplier(p.supplier)===select.value)&&!isPaid(p)).sort((a,b)=>a.due_date.localeCompare(b.due_date)||a.id.localeCompare(b.id));}
 function openPlan(plan,pay=false){
  if(getSaving()||!available||!schedulesReady||isPaid(plan))return;
  const key=normalizeSupplier(plan.supplier),group=suppliers().find(g=>g.key===key);
  if(!group){message('Bu vadenin bayi masrafları bulunamadı.',true);return;}
  if(pay&&cents(plan.amount)>group.rows.filter(p=>p.purchase_date<=today()).reduce((n,p)=>n+cents(debt(p)),0)){message('Vade tutarı güncel borçtan fazla. Önce vadeli kaydın tutarını düzenle.',true);return;}
  reset(key);if(pay){planned=plan;requestId=plan.id;}else planEditing=plan;
  $('#payment-method').value=pay?'cash':'deferred';setNumberInputValue($('#payment-amount'),plan.amount);$('#payment-date').value=pay?today():plan.due_date;$('#payment-note').value=plan.notes||'';
  $('#payment-title').textContent=pay?'Vadeli Ödemeyi Tamamla':'Vadeli Ödemeyi Düzenle';$('#payment-cancel').hidden=false;options(key);paymentMethod();render();message(pay?'Ödemeyi yaptığın tarihi kontrol edip kaydet. Tutar bayinin borcundan düşecek.':'Tutarı veya vade tarihini değiştirip kaydedebilirsin.');onShowPayment();form.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});
 }
 async function removePlan(plan){
  if(getSaving()||!session||isPaid(plan)||!confirm('Bu ileri vade kaydı kaldırılsın mı? Bayinin kalan borcu değişmez.'))return;
  const uid=session.user.id;setSaving(true);
  try{const {error}=await getClient().from('farmer_scheduled_payments').delete().eq('id',plan.id).eq('user_id',uid).select('id').single();if(error)throw error;if(session?.user.id!==uid)return;if(planEditing?.id===plan.id||planned?.id===plan.id)reset(select.value);await refresh();message('İleri vade kaydı kaldırıldı.');}
  catch(error){if(session?.user.id===uid)message(stockError(error),true);}
  finally{setSaving(false);}
 }
 function renderPlans(){
  const list=$('#payment-schedules-list');list.replaceChildren();$('#payment-schedules-total').textContent='';
  $('#payment-schedules-status').textContent=!session?'Vadeli ödemelerini görmek için giriş yap.':!schedulesReady?'Vadeli kayıtlar yüklenemedi. Sayfanın Yenile düğmesiyle tekrar dene.':'';
  if(!available||!schedulesReady)return;
  const rows=scopedPlans();$('#payment-schedules-total').textContent='Bekleyen: '+money(rows.reduce((n,p)=>n+cents(p.amount),0)/100);
  for(const p of rows){
   const notice=dueDateStatus(p.due_date,Number(p.amount),today()),card=el('article',undefined,'due-date-card is-'+notice.state),heading=el('div',undefined,'due-date-heading');
   heading.append(el('h4',p.supplier),el('span',notice.label,'due-date-badge'));card.append(heading);metrics(card,[['Vade Tarihi',date(p.due_date)],['Ödenecek Tutar',money(p.amount)]]);
   if(p.notes)card.append(el('p',p.notes));const actions=el('div',undefined,'stock-row-actions');actions.append(button('Ödeme Yapıldı',()=>openPlan(p,true)),button('Düzenle',()=>openPlan(p)),button('Vadeyi Kaldır',()=>removePlan(p)));card.append(actions);list.append(card);
  }
  if(!rows.length)list.append(el('p','Bu sezon ve firma seçimi için bekleyen vadeli ödeme yok.','payment-help'));
 }
 function paymentGroups(group){
  const ids=new Set(group.rows.map(p=>p.id)),result=new Map();
  payments.filter(p=>ids.has(p.purchase_id)).forEach(p=>{
   const key=p.payment_group_id||p.id,entry=result.get(key)||{id:key,legacy:!p.payment_group_id,purchase_id:p.purchase_id,date:p.payment_date,notes:p.notes||'',amount:0,rows:[]};
   entry.amount+=cents(p.amount);entry.rows.push(p);result.set(key,entry);
  });
  return [...result.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 }
 function open(group,record){
  reset(group.key);detailSelect.value=group.key;onShowPayment();
  if(record){record=paymentGroups(suppliers().find(g=>g.key===group.key)).find(r=>r.id===record.id)||record;editing=record;$('#payment-id').value=record.id;setNumberInputValue($('#payment-amount'),record.amount/100);$('#payment-date').value=record.date;$('#payment-note').value=record.notes;$('#payment-title').textContent=__avt("Ödemeyi Düzenle");$('#payment-save').textContent=__avt("Değişiklikleri Kaydet →");$('#payment-cancel').hidden=false;options(group.key);}
  paymentMethod();render();message(record?__avt("Kaydettiğinde ödeme ve bayi borcu birlikte güncellenir."):__avt("Ödenen tutarı ve tarihi gir."));form.scrollIntoView({behavior:'smooth',block:'center'});
 }
 async function remove(record,control){
  const full=suppliers().find(g=>g.key===select.value);if(full)record=paymentGroups(full).find(r=>r.id===record.id)||record;
  if(getSaving()||!session)return;
  if(!confirm(__avt("Bu ödeme kaydı silinsin mi? Tutar, ilgili masrafların kalan borcuna geri eklenecek.")))return;
  setSaving(true);control.disabled=true;const key=select.value;
  try{
   const {error}=await getClient().rpc(record.legacy?'agroverix_delete_inventory_payment':'agroverix_delete_dealer_payment',{p_id:record.id});if(error)throw error;
   if(editing?.id===record.id)reset(key);await refresh();message(__avt("Ödeme silindi. Bayi borcu güncellendi."));
  }catch(error){message(stockError(error),true);}finally{setSaving(false);control.disabled=false;}
 }
 function metrics(parent,values){const row=el('div',undefined,'ledger-amounts');values.forEach(([label,value])=>{const item=el('div');item.append(el('span',label),el('b',value));row.append(item);});parent.append(row);}
 function render(){
  renderPlans();const supplierList=$('#supplier-balances'),list=$('#purchase-ledger');supplierList.replaceChildren();list.replaceChildren();
  const groups=suppliers(seasonPurchases(purchases,seasonYear)),group=groups.find(g=>g.key===detailSelect.value),entryGroup=selected();
  $('#supplier-title').textContent=__avt("Bayi Hesapları");
  $('#dealer-detail-title').textContent=group?group.name+__avt(" · Masraflar ve Ödemeler"):__avt("Bayi Masrafları ve Ödemeleri");
  $('#payment-dealer-hint').textContent=entryGroup?'Tüm sezonlardaki kalan borç: '+money((entryGroup.total-entryGroup.paid)/100)+'. Ödeme en eski açık masraftan başlayarak dağıtılır. Sağdaki kayıtlar '+seasonYear+' sezonunun masraflarına aittir.':__avt("Bayi/firma seçtiğinde masrafları sağ tarafta görünür.");
  if(!available){$('#supplier-empty').hidden=false;$('#ledger-empty').hidden=false;return;}
  groups.forEach(g=>{
   const row=el('div',undefined,'dealer-balance-row');
   const label=el('span',undefined,'dealer-name');label.append(el('small',__avt("Bayi Adı")),el('strong',g.name));row.append(label);
   [[__avt("Toplam Alışveriş"),g.total],[__avt("Toplam Ödenen"),g.paid],[__avt("Kalan"),g.total-g.paid]].forEach(([caption,value])=>{const cell=el('span');cell.append(el('small',caption),el('b',money(value/100)));row.append(cell);});supplierList.append(row);
  });
  $('#supplier-empty').hidden=groups.length>0;
  $('#ledger-empty').hidden=Boolean(group);$('#ledger-empty').textContent=__avt("Alışveriş ve ödeme ayrıntısı için yukarıdan bayi seç.");
  if(!group)return;
  const filter=$('#ledger-filter').value,rows=group.rows.filter(p=>filter==='all'||(filter==='unpaid'?debt(p)>0:debt(p)===0)).sort((a,b)=>a.purchase_date.localeCompare(b.purchase_date)||a.id.localeCompare(b.id));
  rows.forEach(p=>{
   const card=el('article',undefined,'purchase-account'),item=items.find(i=>i.id===p.item_id),history=payments.filter(x=>x.purchase_id===p.id).sort((a,b)=>b.payment_date.localeCompare(a.payment_date));
   card.append(el('h4',name(p)),el('p',categoryLabel(item?.category)+' · '+fmt(p.purchased_quantity)+' '+p.purchased_unit+(p.package_quantity?' × '+fmt(p.package_quantity)+' '+p.package_unit:'')));
   metrics(card,[[__avt("Masraf Tarihi"),date(p.purchase_date)],[__avt("Toplam Alışveriş"),money(p.total_cost)],[__avt("Toplam Ödenen"),money(p.paid_total)],[__avt("Kalan"),money(debt(p))]]);
   if(history.length)card.append(el('p',__avt("Son Ödeme Tarihi: ")+date(history[0].payment_date)));
   if(p.notes)card.append(el('p',p.notes));const actions=el('div',undefined,'stock-row-actions');actions.append(button(__avt("Masrafı Düzenle"),()=>onEditPurchase(p)));card.append(actions);list.append(card);
  });
  if(!rows.length)list.append(el('p',__avt("Bu filtreye uygun masraf bulunamadı."),'payment-help'));
  const history=el('section',undefined,'dealer-payment-history');history.append(el('h4',__avt("Ödeme Geçmişi")));
  const records=paymentGroups(group);
  records.forEach(record=>{
   const card=el('article',undefined,'stock-row'),info=el('div');info.append(el('h4',date(record.date)+' · '+money(record.amount/100)),el('p',record.notes||__avt("Bayi ödemesi")));
   const details=el('details');details.append(el('summary',record.rows.length+__avt(" masraftan düşüldü")));
   record.rows.forEach(row=>{const p=purchases.find(p=>p.id===row.purchase_id);details.append(el('p',(p?date(p.purchase_date)+' · '+name(p):__avt("Masraf"))+' · '+money(row.amount)));});
   const fullGroup=suppliers().find(g=>g.key===group.key),fullRecord=fullGroup&&paymentGroups(fullGroup).find(r=>r.id===record.id);if(fullRecord&&fullRecord.amount!==record.amount)info.append(el('p','Bu sezonun masraflarına düşen pay gösteriliyor. Ödemenin tamamı: '+money(fullRecord.amount/100)+'. Düzenleme tüm ödemeyi değiştirir.'));info.append(details);const actions=el('div',undefined,'stock-row-actions'),del=button('Sil',()=>remove(record,del));actions.append(button(__avt("Düzenle"),()=>open(group,record)),del);card.append(info,actions);history.append(card);
  });
  if(!records.length)history.append(el('p',__avt("Bu bayi için henüz ödeme kaydı yok."),'payment-help'));list.append(history);
 }
 select.addEventListener('change',render);detailSelect.addEventListener('change',render);
 $('#payment-cancel').addEventListener('click',()=>{reset(select.value);render();message('');});
 $('#ledger-filter').addEventListener('change',render);
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(getSaving()||!session||!available)return;
  const group=selected(),amount=parseNumberInput($('#payment-amount').value),paymentDate=$('#payment-date').value;
  if(!group){message(__avt("Önce bayi/firma seç."),true);return;}
  const eligible=group.rows.filter(p=>p.purchase_date<=paymentDate),oldRows=editing?.rows||[];
  let max=eligible.reduce((n,p)=>n+cents(debt(p))+oldRows.filter(r=>r.purchase_id===p.id).reduce((n,r)=>n+cents(r.amount),0),0);
  if(editing?.legacy){const p=purchases.find(p=>p.id===editing.purchase_id);max=cents(debt(p))+editing.amount;}
  if(!paymentDate||!Number.isFinite(amount)||amount<=0||cents(amount)>max){message(__avt("Ödeme tutarı sıfırdan büyük ve ödeme tarihine kadar olan kalan borçtan fazla olmamalı."),true);return;}
  const deferred=$('#payment-method').value==='deferred',uid=session.user.id,key=group.key;
  if(deferred&&!schedulesReady){message('Vadeli ödeme kayıtları yüklenemedi. Yenile düğmesiyle tekrar dene.',true);return;}
  if(!validDueDate(paymentDate)||(!deferred&&paymentDate>today())||(deferred&&!planEditing&&paymentDate<=today())){message(deferred?'İleri vade için bugünden sonraki bir tarih gir.':'Nakit ödeme için bugün veya geçmiş bir tarih gir.',true);return;}
  if(planned&&cents(amount)!==cents(planned.amount)){message('Bu vadeyi öderken kayıtlı tutarı kullan. Tutarı değiştirmek için önce vadeli kaydı düzenle.',true);return;}
  const payload={id:editing?.id||planned?.id||requestId,supplier:group.name,amount:Number(amount.toFixed(2)),payment_date:paymentDate,notes:$('#payment-note').value.trim(),editing:Boolean(editing)};
  if(editing?.legacy)payload.purchase_id=editing.purchase_id;
  setSaving(true);$('#payment-save').disabled=true;message(deferred?'İleri vadeli ödeme kaydediliyor…':__avt("Bayi ödemesi kaydediliyor…"));
  try{
   const result=deferred?await getClient().from('farmer_scheduled_payments').upsert({id:planEditing?.id||requestId,user_id:uid,supplier:group.name,season_year:Number(planEditing?.season_year||seasonYear),amount:payload.amount,due_date:paymentDate,notes:payload.notes,updated_at:new Date().toISOString()},{onConflict:'id'}).select('id').single():await getClient().rpc(editing?.legacy?'agroverix_save_inventory_payment':'agroverix_save_dealer_payment',{p_payment:payload});
   if(result.error)throw result.error;if(session?.user.id!==uid)return;
   reset(key);await refresh();message(deferred?'İleri vade kaydedildi. Henüz ödeme yapılmadığı için kalan borç değişmedi.':__avt("Ödeme kaydedildi. Bayinin kalan borcu güncellendi."));
  }catch(error){if(session?.user.id===uid)message(stockError(error),true);}finally{setSaving(false);$('#payment-save').disabled=false;}
 });
 return {
  update(data){
   const changed=session?.user.id!==data.session?.user.id;session=data.session;seasonYear=data.seasonYear;purchases=data.purchases||[];items=data.items||[];payments=data.payments||[];scheduledPayments=data.scheduledPayments||[];schedulesReady=Boolean(data.schedulesReady);available=Boolean(session&&data.available);
   if(changed){reset();message('');}
   if((planned||planEditing)&&schedulesReady){const id=(planned||planEditing).id;if(!scheduledPayments.some(p=>p.id===id)||payments.some(p=>p.payment_group_id===id)){reset(select.value);message('Vadeli kayıt başka bir işlemle güncellendi. Liste yenilendi.');}}
   if(editing&&!payments.some(p=>(p.payment_group_id||p.id)===editing.id)){reset(select.value);message(__avt("Düzenlenen ödeme artık bulunmuyor. Liste güncellendi."));}
   $('#payment-fields').disabled=!available;$('#payment-availability').textContent=!session?__avt("Ödeme ve bayi hesaplarını görmek için giriş yap."):available?__avt("Bayi/firma seçerek ödemeni kaydet. Sağ tarafta seçtiğin bayinin masrafları ve ödemeleri görünür."):__avt("Ödeme bilgileri yüklenemedi. Sayfayı yenileyerek tekrar dene.");
   options();paymentMethod();render();
  },
  selectPurchase(id){const p=purchases.find(p=>p.id===id);if(p){if(editing||planned||planEditing)reset();options(normalizeSupplier(p.supplier));render();}},
  notify(text){message(text,true);}
 };
}
