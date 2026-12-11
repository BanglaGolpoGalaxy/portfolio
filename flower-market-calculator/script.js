if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('service-worker.js').catch(e=>console.log('SW:',e)));

const HISTORY_KEY='flowerCalcHistory_v7',DRAFT_KEY='flowerCalcDraft_v2',KEEP_DAYS=3,MAX_H=2000,DRAFT_TTL=24*60*60e3,DAY_MS=864e5,mem={};
const storeSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){mem[k]=v}};
const storeGet=k=>{try{const v=localStorage.getItem(k);if(v!==null)return v}catch(e){}return mem[k]??null};
const storeRemove=k=>{try{localStorage.removeItem(k)}catch(e){}delete mem[k]};
const $=s=>document.querySelector(s);
const fmt=(n,d=3)=>!isFinite(n)?'—':(Math.round(n*Math.pow(10,d))/Math.pow(10,d)).toLocaleString('en-IN',{maximumFractionDigits:d});
const r10=n=>{if(!isFinite(n)||n<=0)return 0;const r=Math.round(n),l=r%10;return l<=5?r-l:r+(10-l)};
const r50=g=>Math.round(g/50)*50;
const r100_80=g=>{const gi=Math.round(g),fl=Math.floor(gi/100)*100,rm=gi-fl;return rm>=80?fl+100:fl};
const SESSION_ORDER=['সকাল','দুপুর','বিকাল','রাত'],SESSION_ICON={'সকাল':'🌅','দুপুর':'☀️','বিকাল':'🌇','রাত':'🌙'};
const autoSession=ts=>{const h=new Date(ts||Date.now()).getHours();if(h>=4&&h<11)return'সকাল';if(h>=11&&h<15)return'দুপুর';if(h>=15&&h<18)return'বিকাল';return'রাত'};
const dateKey=ts=>{const d=new Date(ts||Date.now());return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const dateKeyToTs=dk=>{const[y,m,d]=dk.split('-').map(Number);return new Date(y,m-1,d).getTime()};
const dateLabel=dk=>{const t=dateKey(),y=dateKey(Date.now()-DAY_MS),db=dateKey(Date.now()-2*DAY_MS);if(dk===t)return'আজ';if(dk===y)return'গতকাল';if(dk===db)return'পরশু';return dk.split('-').reverse().join('/')};
const sd=ts=>{const d=new Date(ts);return`${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`};
const dd=ts=>{const d=new Date(ts);return`${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
let toastT;
const toast=m=>{const t=$('#toast');if(!t)return;t.textContent=m;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),2200)};

let calcData=null,editId=null,histCache=null,viewDate=dateKey();
const pending=()=>calcData!==null;

function lockUI(l){
  ['personName','rawWeight','rate','bagWeight','waste','sessionSelect'].forEach(id=>{const e=$('#'+id);if(e){e.disabled=l;e.style.opacity=l?.6:''}});
  ['btnCalculate','btnClear'].forEach(id=>{const e=$('#'+id);if(e)e.disabled=l});
  document.querySelectorAll('.qp button').forEach(b=>b.disabled=l);
}
function showCancel(v){const b=$('#btnCancelCalculation');if(b)b.style.display=v?'block':'none'}

function injectExactDisplays(){
  ['resDeduct','resFinalWeight','resTotal'].forEach(id=>{
    const el=$('#'+id);if(!el||$('#'+id+'Exact'))return;
    const sm=document.createElement('div');sm.className='res-exact';sm.id=id+'Exact';
    el.parentNode.insertBefore(sm,el.nextSibling);
  });
}
function setExact(id,txt){const el=$('#'+id+'Exact');if(el)el.textContent=txt}

function renderResults(d){
  if(!d)return;
  const rd=$('#resDeduct');if(rd)rd.textContent=fmt(d.deduction,2)+' কেজি';
  setExact('resDeduct',fmt(d.dedExact??d.deduction,3)+' কেজি');
  const rf=$('#resFinalWeight');if(rf)rf.textContent=fmt(d.finalWeight,2)+' কেজি';
  setExact('resFinalWeight',fmt(d.finalExact??d.finalWeight,3)+' কেজি');
  const rt=$('#resTotal');if(rt)rt.textContent='₹'+fmt(d.totalPrice,0);
  setExact('resTotal','₹'+fmt(d.priceExact??d.totalPrice,2));
  $('#resultsBox')?.classList.add('show');
}

function clearCalc(mode){
  calcData=null;$('#resultsBox')?.classList.remove('show');storeRemove(DRAFT_KEY);lockUI(false);showCancel(false);
  if(mode==='full'){
    ['personName','rawWeight','rate','bagWeight','waste'].forEach(id=>{const e=$('#'+id);if(e)e.value=''});
    const s=$('#sessionSelect');if(s)s.value=autoSession();
  }else if(mode==='partial'){
    const n=$('#personName'),w=$('#rawWeight');if(n)n.value='';if(w)w.value='';
  }
}
function saveDraft(){
  if(!calcData)return;
  const sess=$('#sessionSelect')?.value||autoSession();
  storeSet(DRAFT_KEY,JSON.stringify({...calcData,name:$('#personName')?.value||'',bagWeight:$('#bagWeight')?.value||'',waste:$('#waste')?.value||'',session:sess,_ts:Date.now()}));
}
function restoreDraft(){
  const raw=storeGet(DRAFT_KEY);if(!raw)return;
  try{
    const d=JSON.parse(raw);
    if(!d?.rawWeight||Date.now()-(d._ts||0)>DRAFT_TTL){storeRemove(DRAFT_KEY);return}
    if($('#personName'))$('#personName').value=d.name||'';
    if($('#rawWeight'))$('#rawWeight').value=d.rawWeight;
    if($('#rate'))$('#rate').value=d.rate;
    if($('#bagWeight'))$('#bagWeight').value=d.bagWeight||'';
    if($('#waste'))$('#waste').value=d.waste||'';
    if($('#sessionSelect')&&d.session)$('#sessionSelect').value=d.session;
    calcData=d;renderResults(d);lockUI(true);showCancel(true);
    toast('🔄 আগের হিসাব পুনরুদ্ধার হয়েছে');
  }catch(e){storeRemove(DRAFT_KEY)}
}

function loadHist(){
  if(histCache)return histCache;
  const raw=storeGet(HISTORY_KEY);if(!raw)return histCache=[];
  try{
    const arr=JSON.parse(raw);if(!Array.isArray(arr))return histCache=[];
    const cutoff=Date.now()-KEEP_DAYS*DAY_MS;
    return histCache=arr.filter(h=>h&&typeof h.timestamp==='number'&&h.timestamp>=cutoff).map(h=>({...h,date:h.date||dateKey(h.timestamp),session:h.session||autoSession(h.timestamp)}));
  }catch(e){return histCache=[]}
}
function saveHist(a){
  histCache=a.slice(0,MAX_H);const j=JSON.stringify(histCache);
  try{localStorage.setItem(HISTORY_KEY,j);mem[HISTORY_KEY]=j}
  catch(e){
    try{histCache=histCache.slice(0,Math.floor(histCache.length*.8));localStorage.setItem(HISTORY_KEY,JSON.stringify(histCache));toast('⚠️ স্টোরেজ পূর্ণ — পুরনো ডেটা সরানো হয়েছে')}
    catch(e2){mem[HISTORY_KEY]=j;toast('⚠️ স্টোরেজ সমস্যা')}
  }
}
function delHist(id){saveHist(loadHist().filter(h=>h.id!==id));renderHist();updateCount()}
function updateCount(){const e=$('#historyCount');if(e)e.textContent=loadHist().length}
function getStatus(h){
  const t=h.totalPrice,r=h.received!=null?h.received:t,df=r-t;
  if(Math.abs(df)<.5)return{cls:'paid',text:'পেইড',amount:''};
  if(df>0)return{cls:'refund',text:'পাবো',amount:'₹'+fmt(df,0)};
  return{cls:'due',text:'বাকি',amount:'₹'+fmt(-df,0)};
}

/* Calculate */
$('#btnCalculate')?.addEventListener('click',()=>{
  if(pending())return toast('আগের হিসাব সেভ বা বাতিল করুন');
  const rw=Number($('#rawWeight')?.value),rt=Number($('#rate')?.value);
  const bag=Number($('#bagWeight')?.value)||0,waste=Number($('#waste')?.value)||0;
  if(!(rw>0)||!(rt>0))return toast('⚠️ সঠিক ওজন ও দর দিন');
  if(bag<0||waste<0)return toast('⚠️ ঋণাত্মক মান গ্রহণযোগ্য নয়');
  const bagG=Math.max(0,bag),wasteG=Math.max(0,waste*rw);
  const dedRawG=bagG+wasteG;
  const roundedRawG=r100_80(rw*1000);
  const roundedDedG=r50(dedRawG);
  const finalG=roundedRawG-roundedDedG;
  if(finalG<=0)return toast('⚠️ বাদ দেওয়া ওজন বেশি');
  const dedKg=roundedDedG/1000,finalKg=finalG/1000,roundedRawKg=roundedRawG/1000;
  const totalPrice=r10(finalKg*rt);
  const dedExact=dedRawG/1000,finalExact=rw-dedExact,priceExact=finalExact*rt;
  calcData={rawWeight:rw,roundedRaw:roundedRawKg,finalWeight:finalKg,rate:rt,totalPrice,deduction:dedKg,dedExact,finalExact,priceExact};
  renderResults(calcData);lockUI(true);showCancel(true);saveDraft();
  setTimeout(()=>$('#resultsBox')?.scrollIntoView({block:'nearest',behavior:'smooth'}),100);
});

/* Clear */
$('#btnClear')?.addEventListener('click',()=>{
  if(pending())return toast('আগে সেভ বা বাতিল করুন');
  clearCalc('full');$('#rawWeight')?.focus();
});

/* Save */
$('#btnSave')?.addEventListener('click',()=>{
  if(!calcData)return toast('আগে হিসাব করুন');
  const name=($('#personName')?.value||'').trim()||'নাম নেই';
  const session=$('#sessionSelect')?.value||autoSession();
  const now=Date.now();
  const arr=loadHist();
  arr.unshift({id:now+'_'+Math.random().toString(36).slice(2,9),name,rawWeight:calcData.rawWeight,roundedRaw:calcData.roundedRaw,finalWeight:calcData.finalWeight,rate:calcData.rate,totalPrice:calcData.totalPrice,received:calcData.totalPrice,timestamp:now,date:dateKey(now),session});
  saveHist(arr);updateCount();
  toast('✅ হিস্ট্রিতে যোগ হয়েছে');
  clearCalc('partial');$('#rawWeight')?.focus();
});

/* Render History */
function renderHist(){
  const today=dateKey(),valid=[today,dateKey(Date.now()-DAY_MS),dateKey(Date.now()-2*DAY_MS)];
  if(!valid.includes(viewDate))viewDate=today;
  const all=loadHist(),arr=all.filter(h=>h.date===viewDate);
  arr.sort((a,b)=>{const sa=SESSION_ORDER.indexOf(a.session),sb=SESSION_ORDER.indexOf(b.session);return sa!==sb?sa-sb:a.timestamp-b.timestamp});

  const idx=valid.indexOf(viewDate);
  const dl=$('#dayLabel'),dc=$('#dayCount'),bp=$('#dayPrev'),bn=$('#dayNext');
  if(dl)dl.textContent=dateLabel(viewDate);
  if(dc)dc.textContent=arr.length+' টি';
  if(bp)bp.disabled=idx>=valid.length-1;
  if(bn)bn.disabled=idx<=0;

  const emptyEl=$('#emptyHistory'),wrapEl=$('#tableWrapper'),totalsEl=$('#historyTotals'),actionsEl=$('#historyActions'),clearBtn=$('#btnClearHistory'),bodyEl=$('#historyBody');
  if(clearBtn)clearBtn.disabled=all.length===0;

  if(arr.length===0){
    if(emptyEl)emptyEl.style.display='block';
    if(wrapEl)wrapEl.style.display='none';
    if(totalsEl)totalsEl.style.display='none';
    if(actionsEl)actionsEl.style.display='none';
    if(bodyEl)bodyEl.innerHTML='';
    return;
  }
  if(emptyEl)emptyEl.style.display='none';
  if(wrapEl)wrapEl.style.display='block';
  if(totalsEl)totalsEl.style.display='block';
  if(actionsEl)actionsEl.style.display='flex';

  let tRaw=0,tF=0,tP=0,tPaid=0,tDue=0,tRef=0;
  arr.forEach(h=>{
    const t=+h.totalPrice||0,r=h.received!=null?+h.received||0:t;
    tRaw+=(h.roundedRaw!=null?+h.roundedRaw:+h.rawWeight)||0;
    tF+=+h.finalWeight||0;tP+=t;
    if(r>=t){tPaid+=t;if(r>t)tRef+=r-t}else{tPaid+=r;tDue+=t-r}
  });

  if(bodyEl){
    let html='',last='',n=0;
    arr.forEach(h=>{
      const sess=h.session||autoSession(h.timestamp);
      if(sess!==last){html+=`<tr class="session-row"><td colspan="7">${SESSION_ICON[sess]||''} ${esc(sess)}</td></tr>`;last=sess}
      n++;
      const st=getStatus(h),rr=h.roundedRaw!=null?h.roundedRaw:h.rawWeight;
      html+=`<tr>
        <td style="color:#64748b">${n}</td>
        <td style="text-align:left;padding-left:4px;font-weight:700;font-size:10.5px;word-break:break-word">${esc(h.name)}</td>
        <td>${fmt(rr,1)}</td>
        <td>${fmt(h.finalWeight,2)}</td>
        <td>₹${fmt(h.rate,0)}</td>
        <td class="price-cell"><div class="price-amount">₹${fmt(h.totalPrice,0)}</div><span class="status-badge ${st.cls}">${st.text} ${st.amount}</span><div class="print-date">${sd(h.timestamp)}</div></td>
        <td class="no-print"><button class="btn-row-menu" type="button" onclick="openPay('${esc(h.id)}')">⋮</button></td>
      </tr>`;
    });
    bodyEl.innerHTML=html;
  }

  const set=(s,v)=>{const e=$(s);if(e)e.textContent=v};
  set('#sumRawWeight',fmt(tRaw,1)+' কেজি');
  set('#sumWeight',fmt(tF,2)+' কেজি');
  set('#sumAvg','₹'+fmt(tF>0?tP/tF:0,2));
  set('#sumTotal','₹'+fmt(tP,0));
  const paidEl=$('#sumPaid')||$('#sumReceived');if(paidEl)paidEl.textContent='₹'+fmt(tPaid,0);
  set('#sumDue','₹'+fmt(tDue,0));
  set('#sumRefund','₹'+fmt(tRef,0));
  const mn=Math.min(...arr.map(h=>h.timestamp)),mx=Math.max(...arr.map(h=>h.timestamp));
  set('#printMeta',`${dateLabel(viewDate)} — ${dd(mn)}${dd(mn)!==dd(mx)?' → '+dd(mx):''} | ${arr.length}টি`);
}

function shiftDay(delta){const ts=dateKeyToTs(viewDate)+delta*DAY_MS;viewDate=dateKey(ts);renderHist()}
$('#dayPrev')?.addEventListener('click',()=>shiftDay(-1));
$('#dayNext')?.addEventListener('click',()=>shiftDay(1));

/* Payment Modal */
window.openPay=id=>{
  const item=loadHist().find(h=>h.id===id);if(!item)return;
  editId=id;
  if($('#editName'))$('#editName').value=item.name==='নাম নেই'?'':item.name;
  if($('#editTotal'))$('#editTotal').textContent='₹'+fmt(item.totalPrice,0);
  if($('#editReceived'))$('#editReceived').value=item.received===item.totalPrice?'':item.received;
  updatePay();$('#paymentModal')?.classList.add('show');
};
window.openPaymentModal=window.openPay;

function updatePay(){
  if(!editId)return;
  const item=loadHist().find(h=>h.id===editId);if(!item)return;
  const t=item.totalPrice,str=($('#editReceived')?.value||'').trim();
  const r=str===''?t:Math.max(0,Number(str)||0),df=r-t;
  const box=$('#remainingBox'),lbl=$('#remainingLabel'),amt=$('#remainingAmount');
  if(!box||!lbl||!amt)return;
  if(df===0){box.className='modal-remaining paid';lbl.textContent='সম্পূর্ণ পরিশোধ (Paid)';amt.textContent='₹0'}
  else if(df<0){box.className='modal-remaining due';lbl.textContent='বাকি';amt.textContent='₹'+fmt(-df,0)}
  else{box.className='modal-remaining refund';lbl.textContent='ফেরত দিতে হবে (পাবো)';amt.textContent='₹'+fmt(df,0)}
}

$('#editReceived')?.addEventListener('input',updatePay);
$('#btnSettleModal')?.addEventListener('click',()=>{
  if(!editId)return;const item=loadHist().find(h=>h.id===editId);if(!item)return;
  if($('#editReceived'))$('#editReceived').value=item.totalPrice;updatePay();
});
$('#btnCloseModal')?.addEventListener('click',()=>{$('#paymentModal')?.classList.remove('show');editId=null});
$('#btnSaveModal')?.addEventListener('click',()=>{
  if(!editId)return;const arr=loadHist(),idx=arr.findIndex(h=>h.id===editId);if(idx===-1)return;
  arr[idx].name=($('#editName')?.value||'').trim()||'নাম নেই';
  const s=($('#editReceived')?.value||'').trim();
  arr[idx].received=s===''?arr[idx].totalPrice:Math.max(0,Number(s)||0);
  saveHist(arr);toast('✅ আপডেট হয়েছে');
  $('#paymentModal')?.classList.remove('show');editId=null;renderHist();
});
$('#btnDeleteModal')?.addEventListener('click',()=>{
  if(!editId)return;if(!confirm('⚠️ এই রেকর্ড মুছবেন?'))return;
  delHist(editId);toast('✅ ডিলিট হয়েছে');
  $('#paymentModal')?.classList.remove('show');editId=null;
});

/* Tabs */
document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',()=>{
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  tab.classList.add('active');
  $('#'+tab.dataset.view+'View')?.classList.add('active');
  if(tab.dataset.view==='history')renderHist();
}));

$('#btnClearHistory')?.addEventListener('click',()=>{
  if(!loadHist().length)return;
  if(!confirm('সব হিসাব মুছবেন?'))return;
  storeRemove(HISTORY_KEY);histCache=[];renderHist();updateCount();
  toast('সব হিসাব মুছে ফেলা হয়েছে');
});

/* Share */
const readTxt=(s,f='')=>{const e=$(s);return e?e.textContent:f};
const readNum=s=>Number(readTxt(s,'').replace('₹','').replace(/,/g,''))||0;
$('#btnShareWA')?.addEventListener('click',()=>{
  const arr=loadHist().filter(h=>h.date===viewDate);
  if(!arr.length)return toast('শেয়ার করার ডেটা নেই');
  arr.sort((a,b)=>{const sa=SESSION_ORDER.indexOf(a.session),sb=SESSION_ORDER.indexOf(b.session);return sa!==sb?sa-sb:a.timestamp-b.timestamp});
  const paid=readTxt('#sumPaid')||readTxt('#sumReceived')||'₹0';
  let t=`🌻 *ফুল বাজার হিসাব*\n📅 ${dateLabel(viewDate)} (${dd(arr[0].timestamp)})\n\n`;
  let last='';arr.forEach((h,i)=>{
    const sess=h.session||autoSession(h.timestamp);
    if(sess!==last){t+=`\n*${SESSION_ICON[sess]||''} ${sess}*\n`;last=sess}
    let n=h.name;if(n.length>8)n=n.substring(0,8)+'..';
    t+=`${i+1}. ${n} ${fmt(h.finalWeight,1)} ×${fmt(h.rate,0)} =${fmt(h.totalPrice,0)}\n`;
  });
  t+=`\n➖➖➖➖➖➖➖➖➖➖\n📦 Raw: ${readTxt('#sumRawWeight','0 কেজি')}\n⚖️ Final: ${readTxt('#sumWeight','0 কেজি')}\n📈 Avg: ${readTxt('#sumAvg','₹0')}\n💰 *Total: ${readTxt('#sumTotal','₹0')}*\n💵 Paid: ${paid}\n`;
  if(readNum('#sumDue')>0)t+=`⚠️ Due: ${readTxt('#sumDue','₹0')}\n`;
  if(readNum('#sumRefund')>0)t+=`🔄 Refund: ${readTxt('#sumRefund','₹0')}\n`;
  t+=`➖➖➖➖➖➖➖➖➖➖\n\n_ফুল বাজার ক্যালকুলেটর_`;
  window.open(`https://wa.me/?text=${encodeURIComponent(t)}`,'_blank');
});

$('#btnPrint')?.addEventListener('click',()=>window.print());

/* Contact */
const cM=document.getElementById('contactModal');
document.getElementById('openContactBtn')?.addEventListener('click',()=>cM?.classList.add('show'));
document.getElementById('closeContactBtn')?.addEventListener('click',()=>cM?.classList.remove('show'));
cM?.addEventListener('click',e=>{if(e.target===cM)cM.classList.remove('show')});

/* Keyboard */
if(window.visualViewport){
  const vv=window.visualViewport;
  const chk=()=>document.body.classList.toggle('keyboard-open',(innerHeight-vv.height)>150);
  vv.addEventListener('resize',chk);vv.addEventListener('scroll',chk);chk();
}
document.querySelectorAll('#calcView input').forEach(i=>i.addEventListener('keypress',e=>{
  if(e.key==='Enter'){e.preventDefault();$('#btnCalculate')?.click()}
}));

/* Quick Picks */
(function(){
  const st=document.createElement('style');
  st.textContent='.qp{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}.qp button{font-size:10px;padding:3px 8px;border:1px solid #cbd5e1;background:#eef2ff;color:#4338ca;border-radius:12px;cursor:pointer;font-family:inherit;font-weight:700;line-height:1.2}.qp button:active{background:#4f46e5;color:#fff}.qp button:disabled{opacity:.4;pointer-events:none}';
  document.head.appendChild(st);
  const mk=(id,vals)=>{
    const inp=$('#'+id);if(!inp)return;
    const w=document.createElement('div');w.className='qp';
    vals.forEach(v=>{
      const b=document.createElement('button');b.type='button';b.textContent=v;
      b.onclick=e=>{e.preventDefault();if(inp.disabled)return;inp.value=v;inp.dispatchEvent(new Event('input',{bubbles:true}))};
      w.appendChild(b);
    });
    const c=document.createElement('button');c.type='button';c.textContent='✕';c.title='মুছুন';
    c.onclick=e=>{e.preventDefault();if(inp.disabled)return;inp.value='';inp.dispatchEvent(new Event('input',{bubbles:true}))};
    w.appendChild(c);inp.parentNode.appendChild(w);
  };
  mk('bagWeight',[100,150,200,300,400,500,600]);
  mk('waste',[50,100]);
})();

/* Cancel Button */
function ensureCancel(){
  let b=$('#btnCancelCalculation');
  if(!b){
    const sv=$('#btnSave');if(!sv||!sv.parentNode)return;
    b=document.createElement('button');
    b.id='btnCancelCalculation';b.type='button';b.textContent='✖ বাতিল করুন';
    b.style.cssText='width:100%;padding:8px;margin-top:6px;background:#f1f5f9;color:#475569;border:1px solid #e2e8f0;border-radius:10px;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer';
    sv.parentNode.insertBefore(b,sv.nextSibling);
  }
  b.style.display='none';
  b.addEventListener('click',()=>{
    if(!pending())return toast('বাতিল করার মতো কিছু নেই');
    clearCalc('none');toast('হিসাব বাতিল হয়েছে');$('#rawWeight')?.focus();
  });
}

/* Summary Raw Row Injection */
function injectRawSummaryRow(){
  if($('#sumRawWeight'))return;
  const totals=$('#historyTotals');if(!totals)return;
  const row=document.createElement('div');row.className='total-row';
  row.innerHTML='<span>📦 মোট কাঁচামাল:</span><strong id="sumRawWeight">0 কেজি</strong>';
  totals.insertBefore(row,totals.firstChild);
}

/* Init */
ensureCancel();
injectExactDisplays();
injectRawSummaryRow();
document.querySelectorAll('button').forEach(b=>{if(!b.hasAttribute('type')||b.type==='submit')b.type='button'});
const sessSel=$('#sessionSelect');
if(sessSel&&!sessSel.value)sessSel.value=autoSession();
restoreDraft();updateCount();
const yr=document.getElementById('year');if(yr)yr.textContent=new Date().getFullYear();
addEventListener('storage',e=>{if(e.key===HISTORY_KEY)histCache=null});
