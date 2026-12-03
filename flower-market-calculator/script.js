/* ==================== PWA Service Worker ==================== */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js')
      .catch(e => console.log('SW Register fail:', e));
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
  } catch(e) {
    memoryStore[key] = val;
  }
}

function storeGet(key) {
  try {
    const v = localStorage.getItem(key);
    if (v !== null) return v;
  } catch(e) {}

  return memoryStore[key] ?? null;
}

function storeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch(e) {}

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

  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function dateOnly(ts) {
  const d = new Date(ts);

  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    };

    return entities[char];
  });
}

let toastTimer;

function showToast(msg) {
  const toast = document.getElementById('toast');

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

/* ==================== Calculation Lock ==================== */
function hasPendingCalculation() {
  return calculatedData !== null;
}

function clearPendingCalculation(clearInputs = false) {
  calculatedData = null;

  $('#resultsBox').classList.remove('show');

  if (clearInputs) {
    $('#personName').value = '';
    $('#rawWeight').value = '';
    $('#rate').value = '';
    $('#bagWeight').value = '';
    $('#waste').value = '';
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

  } catch(e) {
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

  $('#historyCount').textContent = count;
}

/* ==================== Status Helper ==================== */
function getStatus(entry) {
  const total = entry.totalPrice;

  const received = entry.received !== undefined
    ? entry.received
    : total;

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
$('#btnCalculate').addEventListener('click', () => {

  // আগের হিসাব নিষ্পত্তি না হলে নতুন হিসাব বন্ধ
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

  const finalWeight = Math.max(
    0,
    rawWeight - totalDeduction
  );

  const totalPrice = roundToTen(finalWeight * rate);

  if (finalWeight <= 0) {
    return showToast('⚠️ ব্যাগ ও বর্জ্য মোট ওজনের চেয়ে বেশি!');
  }

  calculatedData = {
    rawWeight,
    finalWeight,
    rate,
    totalPrice,
    deduction: totalDeduction
  };

  $('#resDeduct').textContent =
    formatNum(totalDeduction) + ' কেজি';

  $('#resFinalWeight').textContent =
    formatNum(finalWeight) + ' কেজি';

  $('#resTotal').textContent =
    '₹' + formatNum(totalPrice, 0);

  $('#resultsBox').classList.add('show');

  setTimeout(() => {
    $('#resultsBox').scrollIntoView({
      block: 'nearest',
      behavior: 'smooth'
    });
  }, 100);
});

/* ==================== Clear Button ==================== */
$('#btnClear').addEventListener('click', () => {

  // হিসাব অপেক্ষমাণ থাকলে ক্লিয়ার করা যাবে না
  if (hasPendingCalculation()) {
    return showToast('আগে হিসাবটি যোগ করুন অথবা বাতিল করুন');
  }

  clearPendingCalculation(true);

  $('#rawWeight').focus();
});

/* ==================== Cancel Calculation ==================== */
$('#btnCancelCalculation').addEventListener('click', () => {

  if (!hasPendingCalculation()) {
    return showToast('বাতিল করার মতো কোনো হিসাব নেই');
  }

  clearPendingCalculation(false);

  showToast('হিসাব বাতিল করা হয়েছে');

  $('#rawWeight').focus();
});

/* ==================== Save to History ==================== */
$('#btnSave').addEventListener('click', () => {

  if (!calculatedData) {
    return showToast('আগে হিসাব করুন');
  }

  const name =
    $('#personName').value.trim() || 'নাম নেই';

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

  showToast('✅ হিস্ট্রিতে যোগ হয়েছে');

  clearPendingCalculation(true);

  $('#rawWeight').focus();
});

/* ==================== Render History ==================== */
function renderHistory() {

  const arr = loadHistory();

  const emptyEl = $('#emptyHistory');
  const wrapEl = $('#tableWrapper');
  const bodyEl = $('#historyBody');
  const clearBtn = $('#btnClearHistory');
  const totalsEl = $('#historyTotals');
  const actionsEl = $('#historyActions');

  if (arr.length === 0) {

    emptyEl.style.display = 'block';
    wrapEl.style.display = 'none';
    totalsEl.style.display = 'none';
    actionsEl.style.display = 'none';

    clearBtn.disabled = true;

    return;
  }

  emptyEl.style.display = 'none';
  wrapEl.style.display = 'block';
  totalsEl.style.display = 'block';
  actionsEl.style.display = 'flex';

  clearBtn.disabled = false;

  let totalFinal = 0;
  let sumTotalPrice = 0;
  let sumPaid = 0;
  let sumDue = 0;
  let sumRefund = 0;

  bodyEl.innerHTML = arr.map((h, i) => {

    const st = getStatus(h);

    const total = Number(h.totalPrice);

    const received = h.received !== undefined
      ? Number(h.received)
      : total;

    // Summaries calculation
    totalFinal += Number(h.finalWeight);

    sumTotalPrice += total;

    if (received >= total) {

      sumPaid += total;

      if (received > total) {
        sumRefund += (received - total);
      }

    } else {

      sumPaid += received;
      sumDue += (total - received);

    }

    return `
      <tr>

        <td style="color:#64748b;">
          ${arr.length - i}
        </td>

        <td style="text-align:left;padding-left:4px;font-weight:700;font-size:10.5px;word-break:break-word;">
          ${escapeHTML(h.name)}
        </td>

        <td>${formatNum(h.rawWeight, 2)}</td>

        <td>${formatNum(h.finalWeight, 2)}</td>

        <td>₹${formatNum(h.rate, 0)}</td>

        <td class="price-cell">

          <div class="price-amount">
            ₹${formatNum(h.totalPrice, 0)}
          </div>

          <span class="status-badge ${st.cls}">
            ${st.text} ${st.amount}
          </span>

          <div class="print-date">
            ${shortDate(h.timestamp)}
          </div>

        </td>

        <td class="no-print">

          <button
            class="btn-row-menu"
            onclick="openPaymentModal('${escapeHTML(h.id)}')"
          >
            ⋮
          </button>

        </td>

      </tr>
    `;

  }).join('');

  const avg = totalFinal > 0
    ? (sumTotalPrice / totalFinal)
    : 0;

  $('#sumWeight').textContent =
    formatNum(totalFinal, 2) + ' কেজি';

  $('#sumAvg').textContent =
    '₹' + formatNum(avg, 2);

  $('#sumTotal').textContent =
    '₹' + formatNum(sumTotalPrice, 0);

  // Payment Breakdown
  $('#sumPaid').textContent =
    '₹' + formatNum(sumPaid, 0);

  $('#sumDue').textContent =
    '₹' + formatNum(sumDue, 0);

  $('#sumRefund').textContent =
    '₹' + formatNum(sumRefund, 0);

  const minTs = Math.min(...arr.map(h => h.timestamp));
  const maxTs = Math.max(...arr.map(h => h.timestamp));

  $('#printMeta').textContent =
    'রেঞ্জ: ' +
    dateOnly(minTs) +
    ' — ' +
    dateOnly(maxTs) +
    '  |  ' +
    arr.length +
    'টি হিসাব';
}

/* ==================== Payment Modal ==================== */
window.openPaymentModal = (id) => {

  const arr = loadHistory();

  const item = arr.find(x => x.id === id);

  if (!item) return;

  editingId = id;

  // নাম নেই থাকলে ইনপুট ফাঁকা থাকবে
  $('#editName').value =
    item.name === 'নাম নেই' ? '' : item.name;

  $('#editTotal').textContent =
    '₹' + formatNum(item.totalPrice, 0);

  if (item.received === item.totalPrice) {
    $('#editReceived').value = '';
  } else {
    $('#editReceived').value = item.received;
  }

  updatePaymentCalculation();

  $('#paymentModal').classList.add('show');
};

function updatePaymentCalculation() {

  if (!editingId) return;

  const arr = loadHistory();

  const item = arr.find(x => x.id === editingId);

  if (!item) return;

  const total = item.totalPrice;

  const inputStr = $('#editReceived').value.trim();

  const received = inputStr === ''
    ? total
    : (Number(inputStr) || 0);

  const diff = received - total;

  const box = $('#remainingBox');
  const label = $('#remainingLabel');
  const amt = $('#remainingAmount');

  if (diff === 0) {

    box.className = 'modal-remaining paid';

    label.textContent = 'সম্পূর্ণ পরিশোধ (Paid)';

    amt.textContent = '₹0';

  } else if (diff < 0) {

    box.className = 'modal-remaining due';

    label.textContent = 'বাকি';

    amt.textContent =
      '₹' + formatNum(Math.abs(diff), 0);

  } else {

    box.className = 'modal-remaining refund';

    label.textContent = 'ফেরত দিতে হবে (পাবো)';

    amt.textContent =
      '₹' + formatNum(diff, 0);

  }
}

$('#editReceived').addEventListener(
  'input',
  updatePaymentCalculation
);

/* Settle Payment */
$('#btnSettleModal').addEventListener('click', () => {

  if (!editingId) return;

  const arr = loadHistory();

  const item = arr.find(x => x.id === editingId);

  if (!item) return;

  $('#editReceived').value = item.totalPrice;

  updatePaymentCalculation();
});

/* Close Payment Modal */
$('#btnCloseModal').addEventListener('click', () => {

  $('#paymentModal').classList.remove('show');

  editingId = null;
});

/* Save Payment Information */
$('#btnSaveModal').addEventListener('click', () => {

  if (!editingId) return;

  const arr = loadHistory();

  const idx = arr.findIndex(x => x.id === editingId);

  if (idx === -1) return;

  const newName =
    $('#editName').value.trim() || 'নাম নেই';

  const inputStr = $('#editReceived').value.trim();

  const received = inputStr === ''
    ? arr[idx].totalPrice
    : (Number(inputStr) || 0);

  arr[idx].name = newName;
  arr[idx].received = received;

  saveHistoryArr(arr);

  showToast('✅ আপডেট হয়েছে');

  $('#paymentModal').classList.remove('show');

  editingId = null;

  renderHistory();
});

/* Delete History Record */
$('#btnDeleteModal').addEventListener('click', () => {

  if (!editingId) return;

  if (!confirm('⚠️ আপনি কি নিশ্চিত এই রেকর্ডটি মুছতে চান?')) {
    return;
  }

  deleteHistory(editingId);

  showToast('✅ ডিলিট হয়েছে');

  $('#paymentModal').classList.remove('show');

  editingId = null;
});

/* ==================== Tabs & Clear ==================== */
document.querySelectorAll('.tab').forEach(tab => {

  tab.addEventListener('click', () => {

    document.querySelectorAll('.tab').forEach(t => {
      t.classList.remove('active');
    });

    document.querySelectorAll('.view').forEach(v => {
      v.classList.remove('active');
    });

    tab.classList.add('active');

    $('#' + tab.dataset.view + 'View').classList.add('active');

    if (tab.dataset.view === 'history') {
      renderHistory();
    }
  });

});

/* Clear All History */
$('#btnClearHistory').addEventListener('click', () => {

  if (loadHistory().length === 0) return;

  if (confirm('সব হিসাব মুছে ফেলবেন? এটি ফিরিয়ে আনা যাবে না।')) {

    storeRemove(HISTORY_KEY);

    renderHistory();

    updateHistoryCount();

    showToast('সব হিসাব মুছে ফেলা হয়েছে');
  }
});

/* ==================== Share & Print ==================== */
$('#btnShareWA').addEventListener('click', () => {

  const arr = loadHistory();

  if (arr.length === 0) {
    return showToast('শেয়ার করার মতো ডেটা নেই');
  }

  let text = `🌻 *ফুল বাজার হিসাব* 🌻\n`;

  text += `📅 তারিখ: ${new Date().toLocaleDateString('en-GB')}\n\n`;

  text += `Sl Name Qty Rate Total\n`;

  [...arr].reverse().forEach((h, i) => {

    let name = h.name;

    if (name.length > 8) {
      name = name.substring(0, 8) + '..';
    }

    text += `${i+1}. ${name} ${formatNum(h.finalWeight, 1)} ×${formatNum(h.rate, 0)} =${formatNum(h.totalPrice, 0)}\n`;

  });

  text += `\n➖➖➖➖➖➖➖➖➖➖\n`;

  text += `⚖️ Total Wt: ${$('#sumWeight').textContent}\n`;

  text += `📈 Average: ${$('#sumAvg').textContent}\n`;

  text += `💰 *Grand Total: ${$('#sumTotal').textContent}*\n`;

  text += `💵 Paid: ${$('#sumPaid').textContent}\n`;

  if (
    Number(
      $('#sumDue').textContent
        .replace('₹', '')
        .replace(/,/g, '')
    ) > 0
  ) {
    text += `⚠️ Due: ${$('#sumDue').textContent}\n`;
  }

  if (
    Number(
      $('#sumRefund').textContent
        .replace('₹', '')
        .replace(/,/g, '')
    ) > 0
  ) {
    text += `🔄 Refund: ${$('#sumRefund').textContent}\n`;
  }

  text += `➖➖➖➖➖➖➖➖➖➖\n\n`;

  text += `_ফুল বাজার ক্যালকুলেটর_`;

  window.open(
    `https://wa.me/?text=${encodeURIComponent(text)}`,
    '_blank'
  );
});

/* Print */
$('#btnPrint').addEventListener('click', () => {
  window.print();
});

/* ==================== Contact Modal ==================== */
const contactModal = document.getElementById('contactModal');

document.getElementById('openContactBtn').addEventListener('click', () => {
  contactModal.classList.add('show');
});

document.getElementById('closeContactBtn').addEventListener('click', () => {
  contactModal.classList.remove('show');
});

contactModal.addEventListener('click', (e) => {

  if (e.target === contactModal) {
    contactModal.classList.remove('show');
  }

});

/* ==================== Keyboard UI Fix ==================== */
if (window.visualViewport) {

  const vv = window.visualViewport;

  const check = () => {
    document.body.classList.toggle(
      'keyboard-open',
      (window.innerHeight - vv.height) > 150
    );
  };

  vv.addEventListener('resize', check);
  vv.addEventListener('scroll', check);

  check();
}

document.querySelectorAll('#calcView input').forEach(input => {

  input.addEventListener('keypress', e => {

    if (e.key === 'Enter') {

      e.preventDefault();

      $('#btnCalculate').click();
    }

  });

});

/* ==================== Init ==================== */
updateHistoryCount();

document.getElementById('year').textContent =
  new Date().getFullYear();
