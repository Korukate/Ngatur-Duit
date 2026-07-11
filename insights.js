const FALLBACK_RATES = { TWD: 1, HKD: 0.245, JPY: 4.65, USD: 0.0338, EUR: 0.0312, KRW: 46.1, GBP: 0.0265, CNY: 0.243, THB: 1.09, SGD: 0.0438, IDR: 550, MYR: 0.132, CZK: 0.71, DKK: 0.233, CHF: 0.029 };
const SYMBOLS = { TWD: 'NT$', HKD: 'HK$', JPY: 'JPY ', USD: 'US$', EUR: 'EUR ', KRW: 'KRW ', GBP: 'GBP ', CNY: 'CNY ', THB: 'THB ', SGD: 'S$', IDR: 'Rp', MYR: 'RM', CZK: 'Kč', DKK: 'kr', CHF: 'CHF' };
const COLORS = ['#2563eb', '#f97316', '#8b5cf6', '#059669', '#e11d48', '#0891b2'];
const $ = selector => document.querySelector(selector);
const stored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; } };
const state = { month: new Date().toISOString().slice(0, 7), baseCurrency: localStorage.getItem('nd-base-currency') || 'TWD', theme: localStorage.getItem('nd-theme') || 'ocean', expenses: stored('nd-expenses', []), trips: stored('nd-trips', []), rates: { ...FALLBACK_RATES, ...stored('nd-rates', {}) } };
const money = value => `${SYMBOLS[state.baseCurrency] || state.baseCurrency + ' '}${new Intl.NumberFormat('en-US', { maximumFractionDigits: state.baseCurrency === 'JPY' || state.baseCurrency === 'KRW' ? 0 : 2 }).format(value)}`;
const convert = expense => { const rates = expense.rateSnapshot || state.rates; return expense.amount / (rates[expense.currency] || FALLBACK_RATES[expense.currency] || 1) * (rates[state.baseCurrency] || FALLBACK_RATES[state.baseCurrency] || 1); };
const titleFor = month => new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(new Date(month + '-02'));
document.documentElement.dataset.theme = state.theme === 'ocean' ? '' : state.theme;

let chartAnimationFrame = 0;
function drawChart(items, total) {
  const canvas = $('#expense-chart');
  const ratio = window.devicePixelRatio || 1;
  const size = 300;
  canvas.width = size * ratio; canvas.height = size * ratio;
  canvas.style.width = size + 'px'; canvas.style.height = size + 'px';
  const context = canvas.getContext('2d'); context.scale(ratio, ratio);
  const drawFrame = progress => {
    context.clearRect(0, 0, size, size);
    if (!total) { context.beginPath(); context.arc(150, 150, 105, 0, Math.PI * 2); context.strokeStyle = '#e8eaf0'; context.lineWidth = 32; context.stroke(); return; }
    let angle = -Math.PI / 2;
    let remaining = Math.PI * 2 * progress;
    items.forEach((item, index) => {
      const fullSweep = (item.value / total) * Math.PI * 2;
      const sweep = Math.min(fullSweep, Math.max(0, remaining));
      if (sweep > 0) { context.beginPath(); context.arc(150, 150, 105, angle, angle + sweep); context.strokeStyle = COLORS[index % COLORS.length]; context.lineWidth = 32; context.lineCap = 'butt'; context.stroke(); }
      angle += fullSweep;
      remaining -= fullSweep;
    });
  };
  cancelAnimationFrame(chartAnimationFrame);
  if (!total || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { drawFrame(1); return; }
  const startedAt = performance.now();
  const duration = 700;
  const animate = now => {
    const linear = Math.min((now - startedAt) / duration, 1);
    drawFrame(1 - Math.pow(1 - linear, 3));
    if (linear < 1) chartAnimationFrame = requestAnimationFrame(animate);
  };
  chartAnimationFrame = requestAnimationFrame(animate);
}

function render() {
  $('#month-title').textContent = titleFor(state.month);
  $('#chart-subtitle').textContent = `Converted to ${state.baseCurrency}`;
  const entries = state.expenses.filter(expense => expense.date?.startsWith(state.month));
  const total = entries.reduce((sum, expense) => sum + convert(expense), 0);
  $('#monthly-total').textContent = money(total); $('#entry-summary').textContent = `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`;
  const categories = new Map(); entries.forEach(expense => categories.set(expense.category || 'Other', (categories.get(expense.category || 'Other') || 0) + convert(expense)));
  const categoryItems = [...categories].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  drawChart(categoryItems, total);
  const largest = categoryItems[0]; $('#chart-percent').textContent = largest ? `${Math.round((largest.value / total) * 100)}%` : '0%';
  $('#chart-legend').innerHTML = categoryItems.length ? categoryItems.map((item, index) => `<div class="legend-item"><span class="legend-dot" style="background:${COLORS[index % COLORS.length]}"></span><span>${item.name}</span><strong>${money(item.value)}</strong><small>${Math.round(item.value / total * 100)}%</small></div>`).join('') : '<p class="empty-insight">Add expenses to see your breakdown.</p>';
  const spaces = new Map(); entries.forEach(expense => { const trip = state.trips.find(item => item.id === expense.space); const name = expense.space === 'home' ? 'Everyday' : (expense.space === 'subscriptions' ? 'Subscriptions' : (trip?.name || 'Trip')); spaces.set(name, (spaces.get(name) || 0) + convert(expense)); });
  $('#space-breakdown').innerHTML = spaces.size ? [...spaces].sort((a,b)=>b[1]-a[1]).map(([name, value]) => `<article class="breakdown-row"><div><strong>${name}</strong><span>${total ? Math.round(value / total * 100) : 0}% of total</span></div><b>${money(value)}</b></article>`).join('') : '<p class="empty-insight">No spending in this month yet.</p>';
}
function shiftMonth(delta) { const date = new Date(state.month + '-01'); date.setMonth(date.getMonth() + delta); state.month = date.toISOString().slice(0, 7); render(); }
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function openMonthDialog() { const [year, month] = state.month.split('-').map(Number); $('#chosen-month').innerHTML = MONTH_NAMES.map((name, index) => `<option value="${String(index + 1).padStart(2, '0')}" ${index + 1 === month ? 'selected' : ''}>${name}</option>`).join(''); $('#chosen-year').innerHTML = Array.from({length: 11}, (_, index) => year - 5 + index).map(value => `<option value="${value}" ${value === year ? 'selected' : ''}>${value}</option>`).join(''); $('#month-dialog').showModal(); }
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog')?.close()));
$('#month-picker-button').onclick = openMonthDialog; $('#month-form').onsubmit = event => { event.preventDefault(); state.month = `${$('#chosen-year').value}-${$('#chosen-month').value}`; $('#month-dialog').close(); render(); }; $('#previous-month').onclick = () => shiftMonth(-1); $('#next-month').onclick = () => shiftMonth(1);
window.addEventListener('resize', render); render();
