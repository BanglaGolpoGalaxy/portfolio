/* ==================== PWA Service Worker ==================== */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let newWorker;

    navigator.serviceWorker.register('service-worker.js')
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          newWorker = reg.installing;

          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateBanner(newWorker);
            }
          });
        });
      })
      .catch(e => console.log('SW Register fail:', e));

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) {
        window.location.reload();
        refreshing = true;
      }
    });
  });
}

function showUpdateBanner(worker) {
  if (document.getElementById('sw-update-banner')) return;

  const banner = document.createElement('div');
  banner.id = 'sw-update-banner';
  banner.style.cssText = `
    position: fixed;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: #1e293b;
    color: #fff;
    padding: 12px 18px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    gap: 14px;
    box-shadow: 0 6px 16px rgba(0,0,0,0.3);
    z-index: 99999;
    font-size: 14px;
    white-space: nowrap;
  `;

  banner.innerHTML = `
    <span>✨ নতুন আপডেট এসেছে!</span>
    <button id="sw-update-btn" style="
      background: #10b981;
      color: white;
      border: none;
      padding: 6px 12px;
      border-radius: 6px;
      font-weight: bold;
      cursor: pointer;
    ">আপডেট করুন</button>
  `;

  document.body.appendChild(banner);

  document.getElementById('sw-update-btn').addEventListener('click', () => {
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
}

/* ==================== Storage ==================== */
const HISTORY_KEY = 'flowerCalcHistory_v5';
const HISTORY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_HISTORY = 100;

const memoryStore = {};

function storeSet(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch (e) {
    memoryStore[key] = val;
  }
}

function storeGet(key) {
  try {
    const v = localStorage.getItem(key);
    if (v !== null) return v;
  } catch (e) {}

  return memoryStore[key] ?? null;
}

function storeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {}

  delete memoryStore[key];
}

/* ==================== Format & Helpers ==================== */
function formatNum(n, maxDec = 3) {
  if (!isFinite(n)) return '—';

  const f = Math.pow(10, maxDec);
  const r = Math.round(n * f) / f;

  return r.toLocaleString('en-IN', {
    maximumFractionDigits: maxDec
  });
}

function roundToTen(n) {
  if (!isFinite(n) || n <= 0) return 0;

  const r = Math.round(n);
  const lastDigit = r % 10;

  if (lastDigit <= 5) {
    return r - lastDigit;
  }

  return r + (10 - lastDigit);
}

function shortDate(ts) {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function dateOnly(ts) {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return entities[char];
  });
}

let toastTimer;

function showToast(msg) {
  const toast = document.getElementById('toast');
  if (!toast) return;

  toast.textContent = msg;
  toast.classList.add('show');

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 2000);
}

/* ==================== State ==================== */
let calculatedData = null;
let editingId = null;

const $ = (s) => document.querySelector(s);

/* ==================== Calculation Lock & Clear Modes ==================== */
function hasPendingCalculation() {
  return calculatedData !== null;
}

// clearMode: 'none' (কিছুই মুছবে না), 'partial' (শুধু নাম ও কাঁচা ওজন মুছবে), 'all' (সব মুছবে)
function clearPendingCalculation(clearMode = 'none') {
  calculatedData = null;

  const resultsBox = $('#resultsBox');
  if (resultsBox) resultsBox.classList.remove('show');

  if (clearMode === 'partial') {
    if ($('#personName')) $('#personName').value = '';
    if ($('#rawWeight')) $('#rawWeight').value = '';
  } else if (clearMode === 'all') {
    if ($('#personName')) $('#personName').value = '';
    if ($('#rawWeight')) $('#rawWeight').value = '';
    if ($('#rate')) $('#rate').value = '';
    if ($('#bagWeight')) $('#bagWeight').value = '';
    if ($('#waste')) $('#waste').value = '';
  }
}

/* ==================== History Operations ==================== */
function loadHistory() {
  const raw = storeGet(HISTORY_KEY);
  if (!raw) return [];

  try {
    let arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];

    const now = Date.now();
    return arr.filter(h =>
      h &&
      typeof h.timestamp === 'number' &&
      (now - h.timestamp) < HISTORY_TTL_MS
    );
  } catch (e) {
    return [];
  }
}

function saveHistoryArr(arr) {
  storeSet(
    HISTORY_KEY,
    JSON.stringify(arr.slice(0, MAX_HISTORY))
  );
}

function deleteHistory(id) {
  const arr = loadHistory().filter(h => h.id !== id);
  saveHistoryArr(arr);
  renderHistory();
  updateHistoryCount();
}

function updateHistoryCount() {
  const count = loadHistory().length;
  const countEl = $('#historyCount');
  if (countEl) countEl.textContent = count;
}

/* ==================== Status Helper ==================== */
function getStatus(entry) {
  const total = Number(entry.totalPrice) || 0;
  const received = entry.received !== undefined ? Number(entry.received) : total;
  const diff = received - total;

  if (Math.abs(diff) < 0.5) {
    return {
      cls: 'paid',
      text: 'পেইড',
      amount: ''
    };
  }

  if (diff > 0) {
    return {
      cls: 'refund',
      text: 'পাবো',
      amount: '₹' + formatNum(diff, 0)
    };
  }

  return {
    cls: 'due',
    text: 'বাকি',
    amount: '₹' + formatNum(-diff, 0)
  };
}

/* ==================== Calculator Logic ==================== */
if ($('#btnCalculate')) {
  $('#btnCalculate').addEventListener('click', () => {
    if (hasPendingCalculation()) {
      return showToast('আগের হিসাবটি যোগ করুন অথবা বাতিল করুন');
    }

    const rawWeight = Number($('#rawWeight').value);
    const rate = Number($('#rate').value);
    const bagWeightGrams = Number($('#bagWeight').value) || 0;
    const wasteGramsPerKg = Number($('#waste').value) || 0;

    if (rawWeight <= 0 || rate <= 0) {
      return showToast('⚠️ সঠিক ওজন ও দর দিন');
    }

    const bagWeightKg = bagWeightGrams / 1000;
    const wasteKg = (wasteGramsPerKg / 1000) * rawWeight;
    const totalDeduction = bagWeightKg + wasteKg;
    const finalWeight = Math.max(0, rawWeight - totalDeduction);

    if (finalWeight <= 0) {
      return showToast('⚠️ ব্যাগ ও বর্জ্য মোট ওজনের চেয়ে বেশি!');
    }

    const totalPrice = roundToTen(finalWeight * rate);

    calculatedData = {
      rawWeight,
      finalWeight,
      rate,
      totalPrice,
      deduction: totalDeduction
    };

    $('#resDeduct').textContent = formatNum(totalDeduction) + ' কেজি';
    $('#resFinalWeight').textContent = formatNum(finalWeight) + ' কেজি';
    $('#resTotal').textContent = '₹' + formatNum(totalPrice, 0);

    $('#resultsBox').classList.add('show');

    setTimeout(() => {
      $('#resultsBox').scrollIntoView({
        block: 'nearest',
        behavior: 'smooth'
      });
    }, 100);
  });
}

/* ==================== Clear Button (All Clear) ==================== */
if ($('#btnClear')) {
  $('#btnClear').addEventListener('click', () => {
    if (hasPendingCalculation()) {
      return showToast('আগে হিসাবটি যোগ করুন অথবা বাতিল করুন');
    }

    clearPendingCalculation('all');
    showToast('সব তথ্য মুছে ফেলা হয়েছে');
    if ($('#rawWeight')) $('#rawWeight').focus();
  });
}

/* ==================== Cancel Calculation ==================== */
if ($('#btnCancelCalculation')) {
  $('#btnCancelCalculation').addEventListener('click', () => {
    if (!hasPendingCalculation()) {
      return showToast('বাতিল করার মতো কোনো হিসাব নেই');
    }

    clearPendingCalculation('none');
    showToast('হিসাব বাতিল করা হয়েছে');
    if ($('#rawWeight')) $('#rawWeight').focus();
  });
}

/* ==================== Save to History ==================== */
if ($('#btnSave')) {
  $('#btnSave').addEventListener('click', () => {
    if (!calculatedData) {
      return showToast('আগে হিসাব করুন');
    }

    const name = $('#personName').value.trim() || 'নাম নেই';

    const newEntry = {
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 9),
      name: name,
      rawWeight: calculatedData.rawWeight,
      finalWeight: calculatedData.finalWeight,
      rate: calculatedData.rate,
      totalPrice: calculatedData.totalPrice,
      received: calculatedData.totalPrice,
      timestamp: Date.now()
    };

    const arr = loadHistory();
    arr.unshift(newEntry);
    saveHistoryArr(arr);

    updateHistoryCount();
    renderHistory();
    showToast('✅ হিস্ট্রিতে যোগ হয়েছে');

    // শুধুমাত্র নাম এবং কাঁচা ওজন খালি করবে, দর/ব্যাগ/বর্জ্য থেকে যাবে
    clearPendingCalculation('partial');

    if ($('#rawWeight')) $('#rawWeight').focus();
  });
}

/* ==================== Render History ==================== */
function renderHistory() {
  const arr = loadHistory();

  const emptyEl = $('#emptyHistory');
  const wrapEl = $('#tableWrapper');
  const bodyEl = $('#historyBody');
  const clearBtn = $('#btnClearHistory');
  const totalsEl = $('#historyTotals');
  const actionsEl = $('#historyActions');

  if (!bodyEl) return;

