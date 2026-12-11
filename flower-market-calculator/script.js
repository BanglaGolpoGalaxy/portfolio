if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('service-worker.js').catch(e=>console.log('SW:',e)));

const HISTORY_KEY='flowerCalcHistory_v9',DRAFT_KEY='flowerCalcDraft_v4',LAST_TYPE_KEY='flowerCalcLastType',WASTE_ON_KEY='flowerCalcWasteOn',KEEP_DAYS=3,MAX_H=2000,DRAFT_TTL=24*60*60e3,DAY_MS=864e5,mem={};
const storeSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){mem[k]=v}};
const storeGet=k=>{try{const v=localStorage.getItem(k);if(v!==null)return v}catch(e){}return mem[k]??null};
const storeRemove=k=>{try{localStorage.removeItem(k)}catch(e){}delete mem[k]};
const $=s=>document.querySelector(s);

/* === 1 decimal everywhere (with float epsilon fix) === */
const round1=x=>Math.round(x*10+1e-10)/10;
const fmt1=n=>!isFinite(n)?'—':(round1(n)).toLocaleString('en-IN',{maximumFractionDigits:1});
const fmtN=(n,d)=>{if(!isFinite(n))return'—';const p=Math.pow(10,d);return(Math.round(n*p+1e-10)/p).toLocaleString('en-IN',{maximumFractionDigits:d})};

const TYPE_ORDER=['রজনী','গাঁদা'];
const TYPE_ICON={'রজনী':'🌸','গাঁদা':'🌺'};
const TYPE_WASTE={'রজনী':50,'গাঁদা':100};
const defaultType=()=>TYPE_ORDER[0];
const normType=s=>TYPE_ICON[s]?s:TYPE_ORDER[0];
const typeWaste=t=>TYPE_WASTE[normType(t)];

const dateKey=ts=>{const d=new Date(ts||Date.now());return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const dateKeyToTs=dk=>{const[y,m,d]=dk.split('-').map(Number);return new Date(y,m-1,d).getTime()};
const dateLabel=dk=>{const t=dateKey(),y=dateKey(Date.now()-DAY_MS),db=dateKey(Date.now()-2*DAY_MS);if(dk===t)return'আজ';if(dk===y)return'গতকাল';if(dk===db)return'পরশু';return dk.split('-').reverse().join('/')};
const sd=ts=>{const d=new Date(ts);return`${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`};
const dd=ts=>{const d=new Date(ts);return`${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
let toastT;
const toast=m=>{const t=$('#toast');if(!t)return;t.textContent=m;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),2400)};

let calcData=null,editId=null,histCache=null,viewDate=dateKey();
let wasteEnabled=storeGet(WASTE_ON_KEY)!=='false';
const pending=()=>calcData!==null;

/* === Type helpers === */
function getType(){const sel=$('#sessionSelect');if(!sel)return defaultType();const v=sel.value;return TYPE_ICON[v]?v:defaultType()}
function setType(t){const sel=$('#sessionSelect');if(!sel)return;const val=normType(t);if(!TYPE_ICON[sel.value]){sel.innerHTML=TYPE_ORDER.map(x=>`<option value="${x}">${TYPE_ICON[x]} ${x}</option>`).join('')}sel.value=val}
function rememberType(t){storeSet(LAST_TYPE_KEY,normType(t))}
function getRememberedType(){return normType(storeGet(LAST_TYPE_KEY)||defaultType())}

/* === Waste toggle === */
function updateWasteToggle(){const btn=$('#wasteToggle');if(!btn)return;if(wasteEnabled){btn.textContent='ON';btn.classList.add('active')}else{btn.textContent='OFF';btn.classList.remove('active')}}
function applyWasteDefault(force){const inp=$('#waste');if(!inp)return;if(!force&&pending())return;if(wasteEnabled){inp.value=typeWaste(getType())}else{inp.value=0}updateWasteToggle()}
function injectWasteToggle(){
  const inp=$('#waste');if(!inp||$('#wasteToggle'))return;
  const parent=inp.parentNode;
  if(parent.classList.contains('waste-wrap'))return;
  const wrap=document.createElement('div');wrap.className='waste-wrap';
  parent.insertBefore(wrap,inp);wrap.appendChild(inp);
  const btn=document.createElement('button');
  btn.type='button';btn.id='wasteToggle';btn.className='waste-toggle';
  wrap.appendChild(btn);
  btn.addEventListener('click',()=>{
    if(pending())return toast('আগে সেভ বা বাতিল করুন');
    wasteEnabled=!wasteEnabled;
    storeSet(WASTE_ON_KEY,wasteEnabled?'true':'false');
    applyWasteDefault(true);
  });
  inp.addEventListener('input',()=>{
    if(pending())return;
    const v=Number(inp.value)||0;
    const def=typeWaste(getType());
    if(v===0&&wasteEnabled){wasteEnabled=false;storeSet(WASTE_ON_KEY,'false');updateWasteToggle()}
    else if(v===def&&!wasteEnabled){wasteEnabled=true;storeSet(WASTE_ON_KEY,'true');updateWasteToggle()}
  });
}

/* === Lock / cancel / clear === */
function lockUI(l){
  ['personName','rawWeight','rate','bagWeight','waste','sessionSelect'].forEach(id=>{const e=$('#'+id);if(e){e.disabled=l;e.style.opacity=l?.6:''}});
  ['btnCalculate','btnClear'].forEach(id=>{const e=$('#'+id);if(e)e.disabled=l});
  document.querySelectorAll('.qp-btn, .qp-popup button, #wasteToggle').forEach(b=>b.disabled=l);
  if(l)document.querySelectorAll('.qp-popup.show').forEach(p=>p.classList.remove('show'));
}
function showCancel(v){const b=$('#btnCancelCalculation');if(b)b.style.display=v?'block':'none'}

function injectExactDisplays(){['resDeduct','resFinalWeight','resTotal'].forEach(id=>{const el=$('#'+id);if(!el||$('#'+id+'Exact'))return;const sm=document.createElement('div');sm.className='res-exact';sm.id=id+'Exact';el.parentNode.insertBefore(sm,el.nextSibling)})}
function setExact(id,txt){const el=$('#'+id+'Exact');if(el)el.textContent=txt}

function renderResults(d){
  if(!d)return;
  const rd=$('#resDeduct');if(rd)rd.textContent=fmt1(d.deduction)+' কেজি';
  setExact('resDeduct',fmtN(d.dedExact??d.deduction,3)+' কেজি');
  const rf=$('#resFinalWeight');if(rf)rf.textContent=fmt1(d.finalWeight)+' কেজি';
  setExact('resFinalWeight',fmtN(d.finalExact??d.finalWeight,3)+' কেজি');
  const rt=$('#resTotal');if(rt)rt.textContent='₹'+fmt1(d.totalPrice);
  setExact('resTotal','₹'+fmtN(d.priceExact??d.totalPrice,2));
  $('#resultsBox')?.classList.add('show');
}

function clearCalc(mode){
  calcData=null;$('#resultsBox')?.classList.remove('show');storeRemove(DRAFT_KEY);lockUI(false);showCancel(false);
  if(mode==='full'){
    ['personName','rawWeight','rate','bagWeight'].forEach(id=>{const e=$('#'+id);if(e)e.value=''});
    setType(getRememberedType());
    applyWasteDefault(true);
  }else if(mode==='partial'){
    const n=$('#personName'),w=$('#rawWeight');if(n)n.value='';if(w)w.value='';
  }
}

/* === Draft === */
function saveDraft(){if(!calcData)return;storeSet(DRAFT_KEY,JSON.stringify({...calcData,name:$('#personName')?.value||'',bagWeight:$('#bagWeight')?.value||'',waste:$('#waste')?.value||'',type:getType(),wasteEnabled,_ts:Date.now()}))}
function restoreDraft(){
  const raw=storeGet(DRAFT_KEY);if(!raw)return;
  try{
    const d=JSON.parse(raw);
    if(!d?.rawWeight||Date.now()-(d._ts||0)>DRAFT_TTL){storeRemove(DRAFT_KEY);return}
    if($('#personName'))$('#personName').value=d.name||'';
    if($('#rawWeight'))$('#rawWeight').value=d.rawWeight;
    if($('#rate'))$('#rate').value=d.rate;
    if($('#bagWeight'))$('#bagWeight').value=d.bagWeight||'';
    if($('#waste'))$('#waste').value=d.waste??(typeWaste(d.type)||50);
    if(d.type)setType(d.type);
    if(typeof d.wasteEnabled==='boolean'){wasteEnabled=d.wasteEnabled;storeSet(WASTE_ON_KEY,wasteEnabled?'true':'false')}
    updateWasteToggle();
    calcData=d;renderResults(d);lockUI(true);showCancel(true);
    toast('🔄 আগের হিসাব পুনরুদ্ধার হয়েছে');
  }catch(e){storeRemove(DRAFT_KEY)}
}

/* === History === */
function loadHist(){
  if(histCache)return histCache;
  const raw=storeGet(HISTORY_KEY);if(!raw)return histCache=[];
  try{
    const arr=JSON.parse(raw);if(!Array.isArray(arr))return histCache=[];
    const cutoff=Date.now()-KEEP_DAYS*DAY_MS;
    return histCache=arr.filter(h=>h&&typeof h.timestamp==='number'&&h.timestamp>=cutoff).map(h=>({...h,date:h.date||dateKey(h.timestamp),type:normType(h.type||h.session)}));
  }catch(e){return histCache=[]}
}
function saveHist(a){
  histCache=a.slice(0,MAX_H);const j=JSON.stringify(histCache);
  try{localStorage.setItem(HISTORY_KEY,j);mem[HISTORY_KEY]=j}
  catch(e){
    try{histCache=histCache.slice(0,Math.floor(histCache.length*.8));localStorage.setItem(HISTORY_KEY,JSON.stringify(histCache));toast('⚠️ স্টোরেজ পূর্ণ')}
    catch(e2){mem[HISTORY_KEY]=j;toast('⚠️ স্টোরেজ সমস্যা')}
  }
}
function delHist(id){saveHist(loadHist().filter(h=>h.id!==id));renderHist();updateCount()}
function updateCount(){const e=$('#historyCount');if(e)e.textContent=loadHist().length}
function updateTypeTabCounts(){const all=loadHist();TYPE_ORDER.forEach(t=>{const cid=t==='রজনী'?'stCountRose':'stCountMarigold';const el=document.getElementById(cid);if(el)el.textContent=all.filter(h=>h.type===t).length})}
function updateTypeTabsUI(active){document.querySelectorAll('.session-tab').forEach(t=>t.classList.toggle('active',t.dataset.session===active))}
function getStatus(h){const t=h.totalPrice,r=h.received!=null?h.received:t,df=r-t;if(Math.abs(df)<.5)return{cls:'paid',text:'পেইড',amount:''};if(df>0)return{cls:'refund',text:'পাবো',amount:'₹'+fmt1(df)};return{cls:'due',text:'বাকি',amount:'₹'+fmt1(-df)}}

/* === Calculate (1 decimal everywhere) === */
$('#btnCalculate')?.addEventListener('click',()=>{
  if(pending())return toast('আগের হিসাব সেভ বা বাতিল করুন');
  const rw=Number($('#rawWeight')?.value),rt=Number($('#rate')?.value);
  const bag=Number($('#bagWeight')?.value)||0,waste=Number($('#waste')?.value)||0;
  if(!(rw>0)||!(rt>0))return toast('⚠️ সঠিক ওজন ও দর দিন');
  if(bag<0||waste<0)return toast('⚠️ ঋণাত্মক মান গ্রহণযোগ্য নয়');
  const bagKg=bag/1000;
  const wasteKg=(waste*rw)/1000;
  const dedRawKg=bagKg+wasteKg;
  const rawRounded=round1(rw);
  const dedRounded=round1(dedRawKg);
  const finalKg=round1(rawRounded-dedRounded);
  if(finalKg<=0)return toast('⚠️ বাদ দেওয়া ওজন বেশি');
  const price=round1(finalKg*rt);
  calcData={rawWeight:rw,roundedRaw:rawRounded,finalWeight:finalKg,rate:rt,totalPrice:price,deduction:dedRounded,dedExact:dedRawKg,finalExact:rw-dedRawKg,priceExact:(rw-dedRawKg)*rt};
  renderResults(calcData);lockUI(true);showCancel(true);saveDraft();
  setTimeout(()=>$('#resultsBox')?.scrollIntoView({block:'nearest',behavior:'smooth'}),100);
});

$('#btnClear')?.addEventListener('click',()=>{if(pending())return toast('আগে সেভ বা বাতিল করুন');clearCalc('full');$('#rawWeight')?.focus()});

$('#btnSave')?.addEventListener('click',()=>{
  if(!calcData)return toast('আগে হিসাব করুন');
  const name=($('#personName')?.value||'').trim()||'নাম নেই';
  const type=getType();rememberType(type);
  const now=Date.now();
  const arr=loadHist();
  arr.unshift({id:now+'_'+Math.random().toString(36).slice(2,9),name,rawWeight:calcData.rawWeight,roundedRaw:calcData.roundedRaw,finalWeight:calcData.finalWeight,rate:calcData.rate,totalPrice:calcData.totalPrice,received:calcData.totalPrice,timestamp:now,date:dateKey(now),type});
  saveHist(arr);updateCount();updateTypeTabCounts();
  toast(`✅ ${TYPE_ICON[type]} ${type}-তে যোগ হয়েছে`);
  clearCalc('partial');$('#rawWeight')?.focus();
});

/* === Render History (type-filtered) === */
function renderHist(){
  const activeType=getType();
  const today=dateKey(),valid=[today,dateKey(Date.now()-DAY_MS),dateKey(Date.now()-2*DAY_MS)];
  if(!valid.includes(viewDate))viewDate=today;
  const all=loadHist();
  const typeAll=all.filter(h=>h.type===activeType);
  const arr=typeAll.filter(h=>h.date===viewDate).sort((a,b)=>a.timestamp-b.timestamp);

  updateTypeTabsUI(activeType);updateTypeTabCounts();

  const idx=valid.indexOf(viewDate);
  const dl=$('#dayLabel'),dc=$('#dayCount'),bp=$('#dayPrev'),bn=$('#dayNext');
  if(dl)dl.textContent=`${TYPE_ICON[activeType]} ${dateLabel(viewDate)}`;
  if(dc)dc.textContent=arr.length+' টি';
  if(bp)bp.disabled=idx>=valid.length-1;
  if(bn)bn.disabled=idx<=0;

  const emptyEl=$('#emptyHistory'),wrapEl=$('#tableWrapper'),totalsEl=$('#historyTotals'),actionsEl=$('#historyActions'),clearBtn=$('#btnClearHistory'),bodyEl=$('#historyBody');
  if(clearBtn){clearBtn.disabled=typeAll.length===0;clearBtn.textContent=`${activeType} মুছুন`}

  if(arr.length===0){
    if(emptyEl){emptyEl.style.display='block';emptyEl.innerHTML=`<span class="empty-icon">📭</span>${TYPE_ICON[activeType]} ${esc(activeType)}-তে এখনো কোনো হিসাব নেই`}
    if(wrapEl)wrapEl.style.display='none';
    if(totalsEl)totalsEl.style.display='none';
    if(actionsEl)actionsEl.style.display='none';
    if(bodyEl)bodyEl.innerHTML='';
    attachTabHandlers();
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
    bodyEl.innerHTML=arr.map((h,i)=>{
      const st=getStatus(h),rr=h.roundedRaw!=null?h.roundedRaw:h.rawWeight;
      return`<tr>
        <td style="color:#64748b">${i+1}</td>
        <td style="text-align:left;padding-left:4px;font-weight:700;font-size:10.5px;word-break:break-word">${esc(h.name)}</td>
        <td>${fmt1(rr)}</td>
        <td>${fmt1(h.finalWeight)}</td>
        <td>₹${fmt1(h.rate)}</td>
        <td class="price-cell"><div class="price-amount">₹${fmt1(h.totalPrice)}</div><span class="status-badge ${st.cls}">${st.text} ${st.amount}</span><div class="print-date">${sd(h.timestamp)}</div></td>
        <td class="no-print"><button class="btn-row-menu" type="button" onclick="openPay('${esc(h.id)}')">⋮</button></td>
      </tr>`;
    }).join('');
  }

  const set=(s,v)=>{const e=$(s);if(e)e.textContent=v};
  set('#sumRawWeight',fmt1(tRaw)+' কেজি');
  set('#sumWeight',fmt1(tF)+' কেজি');
  set('#sumAvg','₹'+fmt1(tF>0?tP/tF:0));
  set('#sumTotal','₹'+fmt1(tP));
  const paidEl=$('#sumPaid')||$('#sumReceived');if(paidEl)paidEl.textContent='₹'+fmt1(tPaid);
  set('#sumDue','₹'+fmt1(tDue));
  set('#sumRefund','₹'+fmt1(tRef));
  const mn=Math.min(...arr.map(h=>h.timestamp)),mx=Math.max(...arr.map(h=>h.timestamp));
  set('#printMeta',`${TYPE_ICON[activeType]} ${activeType} — ${dateLabel(viewDate)} | ${dd(mn)}${dd(mn)!==dd(mx)?' → '+dd(mx):''} | ${arr.length}টি`);

  attachTabHandlers();
}

function shiftDay(delta){const ts=dateKeyToTs(viewDate)+delta*DAY_MS;viewDate=dateKey(ts);renderHist()}
document.addEventListener('click',e=>{
  if(e.target.closest('#dayPrev'))shiftDay(-1);
  if(e.target.closest('#dayNext'))shiftDay(1);
});

/* === Session tabs — bulletproof delegation + direct handlers === */
function handleTabClick(e){
  e.preventDefault();e.stopPropagation();
  const tab=e.currentTarget;
  const target=tab.dataset.session;
  if(!target||!TYPE_ICON[target])return;
  setType(target);rememberType(target);
  viewDate=dateKey();renderHist();
}
function attachTabHandlers(){
  document.querySelectorAll('.session-tab').forEach(tab=>{
    if(tab._h)return;tab._h=true;
    tab.addEventListener('click',handleTabClick);
  });
}
/* Backup: delegation on document bubble phase */
document.addEventListener('click',e=>{
  const tab=e.target.closest?.('.session-tab');
  if(!tab||tab._h)return;
  if(!tab.closest('.session-tabs'))return;
  setType(tab.dataset.session);rememberType(tab.dataset.session);
  viewDate=dateKey();renderHist();
});

/* Dropdown change → live update history + waste */
$('#sessionSelect')?.addEventListener('change',()=>{
  if(wasteEnabled&&!pending()){$('#waste').value=typeWaste(getType());updateWasteToggle()}
  if($('#historyView')?.classList.contains('active')){viewDate=dateKey();renderHist()}
});

/* === Payment Modal === */
window.openPay=id=>{
  const item=loadHist().find(h=>h.id===id);if(!item)return;
  editId=id;
  if($('#editName'))$('#editName').value=item.name==='নাম নেই'?'':item.name;
  if($('#editTotal'))$('#editTotal').textContent='₹'+fmt1(item.totalPrice);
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
  else if(df<0){box.className='modal-remaining due';lbl.textContent='বাকি';amt.textContent='₹'+fmt1(-df)}
  else{box.className='modal-remaining refund';lbl.textContent='ফেরত দিতে হবে (পাবো)';amt.textContent='₹'+fmt1(df)}
}

$('#editReceived')?.addEventListener('input',updatePay);
$('#btnSettleModal')?.addEventListener('click',()=>{if(!editId)return;const item=loadHist().find(h=>h.id===editId);if(!item)return;if($('#editReceived'))$('#editReceived').value=item.totalPrice;updatePay()});
$('#btnCloseModal')?.addEventListener('click',()=>{$('#paymentModal')?.classList.remove('show');editId=null});
$('#btnSaveModal')?.addEventListener('click',()=>{
  if(!editId)return;const arr=loadHist(),idx=arr.findIndex(h=>h.id===editId);if(idx===-1)return;
  arr[idx].name=($('#editName')?.value||'').trim()||'নাম নেই';
  const s=($('#editReceived')?.value||'').trim();
  arr[idx].received=s===''?arr[idx].totalPrice:Math.max(0,Number(s)||0);
  saveHist(arr);toast('✅ আপডেট হয়েছে');$('#paymentModal')?.classList.remove('show');editId=null;renderHist();
});
$('#btnDeleteModal')?.addEventListener('click',()=>{if(!editId)return;if(!confirm('⚠️ এই রেকর্ড মুছবেন?'))return;delHist(editId);toast('✅ ডিলিট হয়েছে');$('#paymentModal')?.classList.remove('show');editId=null});

/* === Tabs (calc/history) === */
document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',()=>{
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  tab.classList.add('active');
  $('#'+tab.dataset.view+'View')?.classList.add('active');
  if(tab.dataset.view==='history'){viewDate=dateKey();renderHist()}
}));

/* Clear current type */
$('#btnClearHistory')?.addEventListener('click',()=>{
  const activeType=getType();const all=loadHist();
  const typeArr=all.filter(h=>h.type===activeType);
  if(!typeArr.length)return toast('মুছে ফেলার মতো ডেটা নেই');
  if(!confirm(`⚠️ "${activeType}"-এর সব হিসাব মুছবেন?\n\nঅন্য ধরন অপরিবর্তিত থাকবে।`))return;
  const remaining=all.filter(h=>h.type!==activeType);
  histCache=remaining;storeSet(HISTORY_KEY,JSON.stringify(remaining));
  renderHist();updateCount();updateTypeTabCounts();
  toast(`"${activeType}" মুছে ফেলা হয়েছে`);
});

/* Share */
const readTxt=(s,f='')=>{const e=$(s);return e?e.textContent:f};
const readNum=s=>Number(readTxt(s,'').replace('₹','').replace(/,/g,''))||0;
$('#btnShareWA')?.addEventListener('click',()=>{
  const activeType=getType();
  const arr=loadHist().filter(h=>h.date===viewDate&&h.type===activeType);
  if(!arr.length)return toast('শেয়ার করার ডেটা নেই');
  arr.sort((a,b)=>a.timestamp-b.timestamp);
  const paid=readTxt('#sumPaid')||readTxt('#sumReceived')||'₹0';
  let t=`🌻 *ফুল বাজার হিসাব*\n${TYPE_ICON[activeType]} *${activeType}*\n📅 ${dateLabel(viewDate)} (${dd(arr[0].timestamp)})\n\n`;
  arr.forEach((h,i)=>{let n=h.name;if(n.length>8)n=n.substring(0,8)+'..';t+=`${i+1}. ${n} ${fmt1(h.finalWeight)} ×${fmt1(h.rate)} =${fmt1(h.totalPrice)}\n`});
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
if(window.visualViewport){const vv=window.visualViewport;const chk=()=>document.body.classList.toggle('keyboard-open',(innerHeight-vv.height)>150);vv.addEventListener('resize',chk);vv.addEventListener('scroll',chk);chk()}
document.querySelectorAll('#calcView input').forEach(i=>i.addEventListener('keypress',e=>{if(e.key==='Enter'){e.preventDefault();$('#btnCalculate')?.click()}}));

/* Quick pick for bagWeight ONLY */
function makeQuickPick(id,vals){
  const inp=$('#'+id);if(!inp)return;
  const parent=inp.parentNode;
  const wrap=document.createElement('div');wrap.className='qp-wrap';
  parent.insertBefore(wrap,inp);wrap.appendChild(inp);
  const btn=document.createElement('button');btn.type='button';btn.className='qp-btn';btn.textContent='▼';wrap.appendChild(btn);
  const pop=document.createElement('div');pop.className='qp-popup';
  vals.forEach(v=>{const b=document.createElement('button');b.type='button';b.textContent=v;b.onclick=e=>{e.preventDefault();e.stopPropagation();inp.value=v;inp.dispatchEvent(new Event('input',{bubbles:true}));hide()};pop.appendChild(b)});
  const clr=document.createElement('button');clr.type='button';clr.className='qp-clear';clr.textContent='✕ মুছুন';clr.onclick=e=>{e.preventDefault();e.stopPropagation();inp.value='';inp.dispatchEvent(new Event('input',{bubbles:true}));hide()};pop.appendChild(clr);
  wrap.appendChild(pop);
  function show(){const r=wrap.getBoundingClientRect();const vh=window.visualViewport?window.visualViewport.height:window.innerHeight;const estimateH=Math.min(280,(vals.length+1)*38+12);if(vh-r.bottom<estimateH&&r.top>vh-r.bottom){pop.classList.add('above')}else{pop.classList.remove('above')}pop.classList.add('show')}
  function hide(){pop.classList.remove('show')}
  btn.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(inp.disabled)return;if(pop.classList.contains('show'))hide();else show()});
  document.addEventListener('click',e=>{if(!wrap.contains(e.target)&&!pop.contains(e.target))hide()});
  window.addEventListener('resize',hide);window.addEventListener('scroll',hide,{passive:true});
  if(window.visualViewport)window.visualViewport.addEventListener('resize',hide);
}

function ensureCancel(){
  const b=$('#btnCancelCalculation');if(!b)return;
  b.style.display='none';
  b.addEventListener('click',()=>{if(!pending())return toast('বাতিল করার মতো কিছু নেই');clearCalc('none');toast('হিসাব বাতিল হয়েছে');$('#rawWeight')?.focus()});
}
function injectRawSummaryRow(){if($('#sumRawWeight'))return;const totals=$('#historyTotals');if(!totals)return;const row=document.createElement('div');row.className='total-row';row.innerHTML='<span>📦 মোট কাঁচামাল:</span><strong id="sumRawWeight">0 কেজি</strong>';totals.insertBefore(row,totals.firstChild)}

/* Force dropdown options (clean HTML has them, but keep safe) */
function forceSessionSelect(){
  let sel=$('#sessionSelect');
  if(sel){
    if(!TYPE_ICON[sel.value]||sel.options.length!==TYPE_ORDER.length){
      sel.innerHTML=TYPE_ORDER.map(t=>`<option value="${t}">${TYPE_ICON[t]} ${t}</option>`).join('');
    }
    const group=sel.closest('.input-group');
    if(group){const lbl=group.querySelector('label');if(lbl)lbl.textContent='🕐 ধরন'}
  }
}
/* Force session tabs (rebuild content only if missing/invalid) */
function forceSessionTabs(){
  const card=$('#historyView')?.querySelector('.card');if(!card)return;
  const header=card.querySelector('.history-header');if(!header)return;
  let tabs=card.querySelector('.session-tabs');
  if(!tabs){
    tabs=document.createElement('div');tabs.className='session-tabs';tabs.id='sessionTabs';
    header.insertAdjacentElement('afterend',tabs);
  }
  const ok=tabs.querySelectorAll('.session-tab').length===TYPE_ORDER.length&&
    Array.from(tabs.querySelectorAll('.session-tab')).every(b=>TYPE_ICON[b.dataset.session]);
  if(!ok){
    tabs.innerHTML=TYPE_ORDER.map(t=>{
      const cid=t==='রজনী'?'stCountRose':'stCountMarigold';
      return`<button type="button" class="session-tab" data-session="${t}">${TYPE_ICON[t]} ${t} <span class="st-count" id="${cid}">0</span></button>`;
    }).join('');
  }
}
function forceDayNav(){
  const card=$('#historyView')?.querySelector('.card');if(!card)return;
  if(card.querySelector('#dayNav'))return;
  const anchor=card.querySelector('.session-tabs')||card.querySelector('.history-header');
  if(!anchor)return;
  const nav=document.createElement('div');nav.className='day-nav';nav.id='dayNav';
  nav.innerHTML='<button type="button" id="dayPrev">◀</button><div class="day-info"><div id="dayLabel">আজ</div><div id="dayCount" class="day-count">0 টি</div></div><button type="button" id="dayNext">▶</button>';
  anchor.insertAdjacentElement('afterend',nav);
}

/* Init */
forceSessionSelect();
forceSessionTabs();
forceDayNav();
injectWasteToggle();
ensureCancel();
injectExactDisplays();
injectRawSummaryRow();
makeQuickPick('bagWeight',[100,150,200,300,400,500,600]);
document.querySelectorAll('button').forEach(b=>{if(!b.hasAttribute('type')||b.type==='submit')b.type='button'});

setType(getRememberedType());
restoreDraft();
updateWasteToggle();
updateCount();
updateTypeTabCounts();
attachTabHandlers();

console.log('[FlowerCalc] types:',Array.from($('#sessionSelect')?.options||[]).map(o=>o.value));
console.log('[FlowerCalc] tabs:',document.querySelectorAll('.session-tab').length);

const yr=document.getElementById('year');if(yr)yr.textContent=new Date().getFullYear();
addEventListener('storage',e=>{if(e.key===HISTORY_KEY)histCache=null});
