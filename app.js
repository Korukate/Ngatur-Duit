const CURRENCIES = ['TWD', 'HKD', 'JPY', 'USD', 'EUR', 'KRW', 'GBP', 'CNY', 'THB', 'SGD', 'IDR'];
// Rates express how much of each currency equals NT$1. They keep totals useful
// when the phone is offline; a live refresh replaces them as soon as possible.
const FALLBACK_RATES = { TWD: 1, HKD: 0.245, JPY: 4.65, USD: 0.0338, EUR: 0.0312, KRW: 46.1, GBP: 0.0265, CNY: 0.243, THB: 1.09, SGD: 0.0438, IDR: 550 };
const SYMBOLS = { TWD:'NT$', HKD:'HK$', JPY:'¥', USD:'US$', EUR:'€', KRW:'₩', GBP:'£', CNY:'CN¥', THB:'฿', SGD:'S$' };
const ICONS = { 'Food & drink':'☕', Transport:'↗', Shopping:'◈', Stay:'⌂', Fun:'✦', Other:'•' };
const store = { get: (key, fallback) => JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)), set: (key, value) => localStorage.setItem(key, JSON.stringify(value)) };
SYMBOLS.IDR = 'Rp';
ICONS.Subscriptions = '↻';
let state = { month: new Date().toISOString().slice(0,7), selectedSpace: 'home', baseCurrency: localStorage.getItem('nd-base-currency') || 'TWD', theme: localStorage.getItem('nd-theme') || 'ocean', expenses: store.get('nd-expenses', []), trips: store.get('nd-trips', []), subscriptions: store.get('nd-subscriptions', []), rates: {...FALLBACK_RATES, ...store.get('nd-rates', {})}, rateTime: localStorage.getItem('nd-rate-time') || '' };
const $ = s => document.querySelector(s); const monthTitle = m => new Intl.DateTimeFormat('en',{month:'long',year:'numeric'}).format(new Date(m+'-02'));
let pendingDelete = null;
// Close buttons are bound directly so a dialog can always be dismissed, even if
// a parent click handler or a form event changes later.
document.querySelectorAll('[data-close]').forEach(button => {
  button.addEventListener('click', () => button.closest('dialog')?.close());
});
function enableSheetSwipeDismiss(selector) {
  const sheet = $(selector);
  const form = sheet?.querySelector('form');
  if (!sheet || !form) return;
  let startY = 0;
  let startScrollTop = 0;
  let distance = 0;
  let dragging = false;
  let dragMode = '';
  const reset = () => {
    sheet.classList.remove('is-dragging', 'is-settling', 'is-closing');
    sheet.style.removeProperty('transform');
  };
  form.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // Controls keep their normal tap, typing, and scrolling behaviour. The
    // rest of the sheet (heading, labels, whitespace, and handle) can dismiss.
    if (event.target.closest('input, select, textarea, button, a, .subscription-list')) return;
    dragging = true; distance = 0; startY = event.clientY; startScrollTop = form.scrollTop;
    dragMode = startScrollTop > 0 ? 'scroll' : 'pending';
    sheet.classList.add('is-dragging');
    sheet.setPointerCapture?.(event.pointerId);
  });
  form.addEventListener('pointermove', event => {
    if (!dragging) return;
    const delta = event.clientY - startY;
    if (dragMode === 'pending' && Math.abs(delta) > 5) dragMode = delta > 0 ? 'dismiss' : 'scroll';
    if (dragMode === 'scroll') {
      form.scrollTop = Math.max(0, startScrollTop - delta);
      // Once a downward scroll reaches the top, a further pull becomes a
      // natural sheet-dismiss gesture.
      if (form.scrollTop === 0 && delta > 0) { dragMode = 'dismiss'; startY = event.clientY; distance = 0; }
      return;
    }
    if (dragMode !== 'dismiss') return;
    distance = Math.max(0, event.clientY - startY);
    sheet.style.transform = `translateY(${distance}px)`;
  });
  const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    if (dragMode === 'dismiss' && distance > 110) {
      sheet.classList.remove('is-dragging');
      sheet.classList.add('is-closing');
      sheet.style.transform = 'translateY(100%)';
      setTimeout(() => { sheet.close(); reset(); }, 220);
      return;
    }
    sheet.classList.remove('is-dragging');
    if (dragMode !== 'dismiss') return;
    sheet.classList.add('is-settling');
    sheet.style.transform = 'translateY(0)';
    setTimeout(reset, 220);
  };
  form.addEventListener('pointerup', finishDrag);
  form.addEventListener('pointercancel', finishDrag);
}
['#expense-dialog', '#trip-dialog', '#subscriptions-dialog'].forEach(enableSheetSwipeDismiss);
// iOS can ignore the viewport zoom hint for accessibility. These listeners
// prevent pinch gestures inside the installed app while preserving vertical scroll.
['gesturestart', 'gesturechange', 'gestureend'].forEach(type => document.addEventListener(type, event => event.preventDefault(), { passive: false }));
document.addEventListener('touchmove', event => { if (event.touches.length > 1) event.preventDefault(); }, { passive: false });
document.addEventListener('focusin', event => {
  const field = event.target;
  if (!field.matches('input, select, textarea') || !field.closest('.sheet')) return;
  setTimeout(() => field.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
});
document.addEventListener('click', event => {
  const removeButton = event.target.closest('[data-remove-subscription]');
  if (!removeButton) return;
  const subscription = state.subscriptions.find(item => item.id === removeButton.dataset.removeSubscription);
  if (subscription && confirm(`Remove ${subscription.name}? Existing monthly entries will be kept.`)) {
    state.subscriptions = state.subscriptions.filter(item => item.id !== subscription.id);
    save(); renderSubscriptions(); render();
  }
}, true);
// A card contains several nested elements. Handle the tap at capture time so
// tapping its icon, label, or amount always selects the intended space.
document.addEventListener('click', event => {
  const spaceButton = event.target.closest('[data-space]');
  if (!spaceButton) return;
  event.stopPropagation();
  state.selectedSpace = spaceButton.dataset.space;
  render();
}, true);
const dateInMonth = d => d.startsWith(state.month); const money = (n,c=state.baseCurrency) => `${SYMBOLS[c]||c+' '}${new Intl.NumberFormat('en-US',{maximumFractionDigits: c==='JPY'||c==='KRW'?0:2}).format(n)}`;
function converted(amount, currency, rateSnapshot) { const rates = rateSnapshot || state.rates; const sourceRate = rates[currency] || FALLBACK_RATES[currency]; const baseRate = rates[state.baseCurrency] || FALLBACK_RATES[state.baseCurrency]; return sourceRate && baseRate ? amount / sourceRate * baseRate : 0; }
function expenseValue(expense) { return converted(expense.amount, expense.currency, expense.rateSnapshot); }
function applyTheme(theme) { document.documentElement.dataset.theme = theme === 'ocean' ? '' : theme; }
applyTheme(state.theme);
let didMigrateRates = false;
state.expenses.forEach(expense => { if (!expense.rateSnapshot) { expense.rateSnapshot = { ...state.rates }; expense.rateDate = state.rateTime ? state.rateTime.slice(0, 10) : new Date().toISOString().slice(0, 10); didMigrateRates = true; } });
if (didMigrateRates) store.set('nd-expenses', state.expenses);
function save() { store.set('nd-expenses',state.expenses); store.set('nd-trips',state.trips); store.set('nd-subscriptions',state.subscriptions); }
function currentSpaces() { return [{id:'home',name:'Everyday',currency:state.baseCurrency,start:state.month+'-01',end:state.month+'-31'}, {id:'subscriptions',name:'Subscriptions',currency:state.baseCurrency,start:state.month+'-01',end:state.month+'-31'}, ...state.trips.filter(t=>t.start.slice(0,7)===state.month || t.end.slice(0,7)===state.month)]; }
function spaceIcon(spaceId) { return spaceId === 'home' ? '⌂' : (spaceId === 'subscriptions' ? '↻' : '✈'); }
function daysInMonth(month) { const [year, number] = month.split('-').map(Number); return new Date(year, number, 0).getDate(); }
function ensureSubscriptionsForMonth(month) {
  const currentMonth = new Date().toISOString().slice(0, 7);
  if (month > currentMonth) return;
  const lastDay = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  let changed = false;
  state.subscriptions.forEach(subscription => {
    if (subscription.startDate > lastDay) return;
    const id = `subscription-${subscription.id}-${month}`;
    if (state.expenses.some(expense => expense.id === id)) return;
    const day = Math.min(Number(subscription.billingDay), daysInMonth(month));
    state.expenses.push({ id, subscriptionId: subscription.id, description: subscription.name, amount: subscription.amount, currency: subscription.currency, date: `${month}-${String(day).padStart(2, '0')}`, space: 'subscriptions', category: subscription.category || 'Subscriptions', rateSnapshot: { ...state.rates }, rateDate: state.rateTime ? state.rateTime.slice(0, 10) : new Date().toISOString().slice(0, 10) });
    changed = true;
  });
  if (changed) save();
}
function render() {
  ensureSubscriptionsForMonth(state.month);
  $('#month-title').textContent = monthTitle(state.month); $('#month-picker').value = state.month;
  const entries = state.expenses.filter(e=>dateInMonth(e.date)); const total = entries.reduce((n,e)=>n+expenseValue(e),0);
  $('#monthly-total').textContent = money(total); $('#summary-detail').textContent = entries.length ? `${entries.length} expense${entries.length===1?'':'s'} across ${new Set(entries.map(e=>e.currency)).size} currenc${new Set(entries.map(e=>e.currency)).size===1?'y':'ies'}.` : 'Add your first expense to get started.';
  $('#expense-count').textContent = `${entries.length} entr${entries.length===1?'y':'ies'}`;
  const spaces = currentSpaces(); if (!spaces.some(s=>s.id===state.selectedSpace)) state.selectedSpace='home';
  $('#spaces').innerHTML = spaces.map(s=>{ const spend=entries.filter(e=>e.space===s.id).reduce((n,e)=>n+expenseValue(e),0); const isTrip=!['home','subscriptions'].includes(s.id); return `<article class="space-card ${s.id===state.selectedSpace?'selected':''}"><button class="space-select" data-space="${s.id}"><div class="flag">${spaceIcon(s.id)}</div><strong>${s.name}</strong><small>${s.id==='home'?'Monthly everyday costs':`${s.start.slice(5).replace('-', '/') } – ${s.end.slice(5).replace('-', '/') } · ${s.currency}`}</small><div class="space-total">${money(spend)}</div></button>${isTrip?`<button class="trip-remove" data-delete-trip="${s.id}" aria-label="Delete ${escapeHtml(s.name)}">×</button>`:''}</article>` }).join('');
  const filtered = entries.filter(e=>state.selectedSpace==='home' ? e.space==='home' : e.space===state.selectedSpace).sort((a,b)=>b.date.localeCompare(a.date));
  $('#expense-list').innerHTML = filtered.length ? filtered.map(e=>`<article class="expense-item"><div class="expense-icon">${ICONS[e.category]||'•'}</div><div class="expense-info"><strong>${escapeHtml(e.description)}</strong><small>${e.category} · ${new Date(e.date+'T12:00').toLocaleDateString('en',{month:'short',day:'numeric'})}</small></div><div class="expense-value">${money(e.amount,e.currency)}${e.currency!==state.baseCurrency?`<small>${money(expenseValue(e))}</small>`:''}</div><button class="delete" data-delete="${e.id}" aria-label="Delete ${escapeHtml(e.description)}">×</button></article>`).join('') : $('#empty-state').innerHTML;
}
function escapeHtml(v){return v.replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}
function currencyOptions(value='TWD'){return CURRENCIES.map(c=>`<option value="${c}" ${c===value?'selected':''}>${c} · ${SYMBOLS[c]}</option>`).join('')}
function openExpense(){ const spaces=currentSpaces(); $('#expense-currency').innerHTML=currencyOptions(); $('#expense-space').innerHTML=spaces.map(s=>`<option value="${s.id}">${s.name}</option>`).join(''); const active=spaces.find(s=>s.id===state.selectedSpace)||spaces[0]; $('#expense-space').value=active.id; $('#expense-currency').value=active.currency; $('#expense-date').value=state.month+'-'+String(Math.min(new Date().getDate(),new Date(state.month.slice(0,4),Number(state.month.slice(5)),0).getDate())).padStart(2,'0'); $('#expense-description').value=''; $('#expense-amount').value=''; $('#expense-dialog').showModal(); setTimeout(()=>$('#expense-description').focus(),100); }
async function refreshRates(){ $('#rate-status').textContent='Refreshing rates…'; try { const res=await fetch('https://api.frankfurter.dev/v1/latest?base=TWD'); if(!res.ok) throw Error(); const data=await res.json(); state.rates={TWD:1,...data.rates}; state.rateTime=new Date().toISOString(); store.set('nd-rates',state.rates); localStorage.setItem('nd-rate-time',state.rateTime); $('#rate-status').textContent='Live rates updated'; render(); } catch { $('#rate-status').textContent=state.rateTime?'Using saved rates':'Rates unavailable'; } }
$('#add-expense').onclick=openExpense; $('#new-trip').onclick=()=>{ const first=state.month+'-01'; $('#trip-name').value=''; $('#trip-start').value=first; $('#trip-end').value=first; $('#trip-currency').innerHTML=currencyOptions('HKD'); $('#trip-dialog').showModal(); };
$('#open-settings').onclick=()=>{ $('#base-currency').innerHTML=currencyOptions(state.baseCurrency); $('#app-theme').value=state.theme; $('#settings-dialog').showModal(); };
$('#settings-form').onsubmit=event=>{ event.preventDefault(); state.baseCurrency=$('#base-currency').value; state.theme=$('#app-theme').value; localStorage.setItem('nd-base-currency',state.baseCurrency); localStorage.setItem('nd-theme',state.theme); applyTheme(state.theme); $('#settings-dialog').close(); render(); };
function renderSubscriptions() { $('#subscription-list').innerHTML = state.subscriptions.length ? state.subscriptions.map(subscription => `<div class="subscription-item"><div><strong>${escapeHtml(subscription.name)}</strong><small>${money(subscription.amount, subscription.currency)} · day ${subscription.billingDay}</small></div><button type="button" class="delete-subscription" data-remove-subscription="${subscription.id}" aria-label="Remove ${escapeHtml(subscription.name)}">Remove</button></div>`).join('') : '<p class="empty-insight">No subscriptions yet.</p>'; }
$('#manage-subscriptions').onclick=()=>{ renderSubscriptions(); $('#subscription-name').value=''; $('#subscription-amount').value=''; $('#subscription-currency').innerHTML=currencyOptions(state.baseCurrency); $('#subscription-day').value=new Date().getDate(); $('#subscription-start').value=state.month+'-01'; $('#subscriptions-dialog').showModal(); };
$('#subscription-form').onsubmit=event=>{ event.preventDefault(); const start=$('#subscription-start').value; state.subscriptions.push({ id:crypto.randomUUID(), name:$('#subscription-name').value.trim(), amount:Number($('#subscription-amount').value), currency:$('#subscription-currency').value, billingDay:Math.min(31, Math.max(1, Number($('#subscription-day').value))), startDate:start, category:$('#subscription-category').value }); save(); ensureSubscriptionsForMonth(state.month); renderSubscriptions(); render(); $('#subscription-name').value=''; $('#subscription-amount').value=''; };
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function openMonthDialog() {
  const [year, month] = state.month.split('-').map(Number);
  $('#chosen-month').innerHTML = MONTH_NAMES.map((name, index) => `<option value="${String(index + 1).padStart(2, '0')}" ${index + 1 === month ? 'selected' : ''}>${name}</option>`).join('');
  $('#chosen-year').innerHTML = Array.from({length: 11}, (_, index) => year - 5 + index).map(value => `<option value="${value}" ${value === year ? 'selected' : ''}>${value}</option>`).join('');
  $('#month-dialog').showModal();
}
$('#month-picker-button').onclick=openMonthDialog;
function animateMonthChange(direction) {
  const shell = $('.app-shell');
  const className = direction === 'previous' ? 'month-transition-previous' : (direction === 'jump' ? 'month-transition-jump' : 'month-transition-next');
  shell.classList.remove('month-transition-previous', 'month-transition-next', 'month-transition-jump');
  void shell.offsetWidth;
  shell.classList.add(className);
  setTimeout(() => shell.classList.remove(className), 320);
}
function setMonth(month, direction = 'jump') {
  state.month = month;
  state.selectedSpace = 'home';
  render();
  animateMonthChange(direction);
}
$('#month-form').onsubmit=event=>{ event.preventDefault(); setMonth(`${$('#chosen-year').value}-${$('#chosen-month').value}`); $('#month-dialog').close(); };
$('#month-picker').onchange=e=>setMonth(e.target.value); $('#previous-month').onclick=()=>{let d=new Date(state.month+'-01');d.setMonth(d.getMonth()-1);setMonth(d.toISOString().slice(0,7),'previous')}; $('#next-month').onclick=()=>{let d=new Date(state.month+'-01');d.setMonth(d.getMonth()+1);setMonth(d.toISOString().slice(0,7),'next')};
$('#expense-form').onsubmit=e=>{e.preventDefault(); const f=e.target; state.expenses.push({id:crypto.randomUUID(),description:$('#expense-description').value.trim(),amount:Number($('#expense-amount').value),currency:$('#expense-currency').value,date:$('#expense-date').value,space:$('#expense-space').value,category:$('#expense-category').value,rateSnapshot:{...state.rates},rateDate:state.rateTime ? state.rateTime.slice(0,10) : new Date().toISOString().slice(0,10)});save(); $('#expense-dialog').close();render()};
$('#trip-form').onsubmit=e=>{e.preventDefault(); if($('#trip-end').value < $('#trip-start').value) return alert('Your end date must be after your start date.'); const id=crypto.randomUUID(); state.trips.push({id,name:$('#trip-name').value.trim(),start:$('#trip-start').value,end:$('#trip-end').value,currency:$('#trip-currency').value}); save(); state.selectedSpace=id; $('#trip-dialog').close();render()};
function requestDelete(kind, id) {
  pendingDelete = { kind, id };
  const isTrip = kind === 'trip';
  $('#delete-eyebrow').textContent = isTrip ? 'REMOVE TRIP' : 'REMOVE EXPENSE';
  $('#delete-title').textContent = isTrip ? 'Delete this trip?' : 'Delete this expense?';
  $('#delete-copy').textContent = isTrip ? 'This trip and every expense inside it will be removed from this device. This action cannot be undone.' : 'This entry will be removed from this device. This action cannot be undone.';
  $('#delete-dialog').showModal();
}
$('#confirm-delete').onclick=()=>{
  if (!pendingDelete) return;
  if (pendingDelete.kind === 'trip') {
    state.trips = state.trips.filter(trip => trip.id !== pendingDelete.id);
    state.expenses = state.expenses.filter(expense => expense.space !== pendingDelete.id);
    state.selectedSpace = 'home';
  } else {
    state.expenses = state.expenses.filter(expense => expense.id !== pendingDelete.id);
  }
  pendingDelete = null; save(); $('#delete-dialog').close(); render();
};
document.addEventListener('click',e=>{ if(e.target.dataset.close)e.target.closest('dialog').close(); if(e.target.dataset.space){state.selectedSpace=e.target.dataset.space;render()} if(e.target.dataset.delete){requestDelete('expense', e.target.dataset.delete)} if(e.target.dataset.deleteTrip){requestDelete('trip', e.target.dataset.deleteTrip)} }); $('#refresh-rates').onclick=refreshRates;
render();
$('#rate-status').textContent = state.rateTime ? 'Using saved rates' : 'Offline rates ready';
// The first versions used an offline service worker that could hold on to old
// GitHub Pages files. Remove it so future published updates load immediately.
if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(registrations => registrations.forEach(registration => registration.unregister()));
if ('caches' in window) caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('ngatur-duit-')).map(key => caches.delete(key))));

// Prefer a browser-friendly rate source, but always retain a conversion value.
// This prevents a temporary network outage from incorrectly counting HKD as TWD.
async function getRateJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`Rate request failed (${response.status})`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function refreshRates() {
  $('#rate-status').textContent = 'Refreshing rates...';
  const symbols = CURRENCIES.filter(currency => currency !== 'TWD').join(',');
  try {
    let liveRates;
    try {
      const data = await getRateJson('https://open.er-api.com/v6/latest/TWD');
      if (data.result !== 'success' || !data.rates?.HKD) throw new Error('Incomplete primary response');
      liveRates = { TWD: 1, ...data.rates };
    } catch {
      const data = await getRateJson(`https://api.frankfurter.dev/v1/latest?base=TWD&symbols=${symbols}`);
      if (!data.rates?.HKD) throw new Error('Incomplete backup response');
      liveRates = { TWD: 1, ...data.rates };
    }
    state.rates = { ...FALLBACK_RATES, ...liveRates };
    state.rateTime = new Date().toISOString();
    store.set('nd-rates', state.rates);
    localStorage.setItem('nd-rate-time', state.rateTime);
    $('#rate-status').textContent = 'Live rates updated';
  } catch {
    state.rates = { ...FALLBACK_RATES, ...state.rates };
    $('#rate-status').textContent = state.rateTime ? 'Using saved rates' : 'Using offline rates';
  }
  render();
}
