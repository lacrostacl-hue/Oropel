/* OROPEL POS v12 — Multi-Página, Dual PC/Celular y Sesión de Vendedor */
const FIREBASE_DB_URL = 'https://oropel-46dc5-default-rtdb.firebaseio.com';
const FIREBASE_ROOT = 'oropel_pos';
const LOCAL_KEY = 'oropel_pos_live_v10';
const SESSION_KEY = 'oropel_pos_session_v12';
const IVA_RATE = 0.19;
const HOTKEY_SLOTS = ['1', '2', '3', 'Q', 'W', 'E', 'A', 'S', 'D', 'Z', 'X', 'C'];
const COLOR_CLASSES = ['btn-orange', 'btn-blue', 'btn-green'];

const DEFAULT_USERS = [
  { id: 'u_admin', name: 'Jano (Admin)', pin: '1234', role: 'admin' },
  { id: 'u_v1', name: 'Vendedor 1', pin: '0000', role: 'cashier' }
];

const EMPTY_STATE = {
  meta: { brand: 'OROPEL', currency: 'CLP', ivaRate: 0.19 },
  config: { pctFree: 60, pctUtil: 20, pctFuel: 20, openingCash: 6000, metaLuz: 30000, metaPetroleo: 40000 },
  users: DEFAULT_USERS,
  families: [],
  products: [],
  sales: [],
  movements: [],
  shift: { open: true, cashier: 'Caja 1', openingCash: 6000 }
};

function deepClone(obj) {
  if (typeof structuredClone === 'function') return structuredClone(obj);
  return JSON.parse(JSON.stringify(obj));
}

let state = deepClone(EMPTY_STATE);
let currentSession = null;
let selectedFamily = 'ALL';
let selectedPaymentMethod = 'Efectivo';
let cart = [];
let keypadBuffer = '';
let btCharacteristic = null;
let isModalOpen = false;
let isSyncing = false;
let isDirty = false;
let lastSyncedAt = null;

const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const endpoint = () => `${FIREBASE_DB_URL.replace(/\/+$/, '')}/${FIREBASE_ROOT}.json`;

/* === DETECTAR DISPOSITIVO === */
function detectDeviceMode() {
  const forced = sessionStorage.getItem('oropel_view_mode');
  if (forced === 'pc' || forced === 'mobile') return forced;
  const ua = navigator.userAgent || '';
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  return (isMobileUA || window.innerWidth <= 820) ? 'mobile' : 'pc';
}

function getBasePath() {
  const p = window.location.pathname;
  if (p.includes('/pc/') || p.includes('/mobile/')) return '../';
  return './';
}

/* === SESIÓN / LOGIN === */
function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

function setSession(user, viewMode) {
  const s = {
    userId: user.id,
    name: user.name,
    role: user.role || 'cashier',
    viewMode: viewMode || detectDeviceMode(),
    loginAt: new Date().toISOString()
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  currentSession = s;
  return s;
}

function logoutSession() {
  localStorage.removeItem(SESSION_KEY);
  currentSession = null;
  window.location.href = getBasePath() + 'index.html';
}

function requireAuth() {
  const s = getSession();
  if (!s || !s.name) {
    window.location.replace(getBasePath() + 'index.html');
    return null;
  }
  currentSession = s;
  const badge = document.getElementById('user-badge');
  if (badge) badge.textContent = `👤 ${s.name}`;
  return s;
}

function switchViewMode(targetMode) {
  sessionStorage.setItem('oropel_view_mode', targetMode);
  const s = getSession();
  if (s) {
    s.viewMode = targetMode;
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  }
  const page = window.PAGE_ID || 'pos';
  const file = page === 'products' ? 'productos.html' : (page === 'history' ? 'historial.html' : 'pos.html');
  window.location.href = getBasePath() + `${targetMode}/${file}`;
}

/* === FECHAS Y CONTABILIDAD === */
function getDateParts(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return { isoDate: `${yyyy}-${mm}-${dd}`, monthKey: `${mm}-${yyyy}`, display: date.toLocaleString('es-CL') };
}

function computeSaleAccounting(total, cost) {
  const t = Number(total) || 0;
  const c = Number(cost) || 0;
  const netSales = Math.round(t / (1 + IVA_RATE));
  const ivaDebit = t - netSales;
  const netCost = Math.round(c / (1 + IVA_RATE));
  const ivaCredit = c - netCost;
  const ivaPayable = ivaDebit - ivaCredit;
  const profit = netSales - netCost;
  const utility = Math.round(profit * 0.20);
  const fuel = Math.round(profit * 0.20);
  const net = profit - utility - fuel;
  return { total: t, cost: c, netSales, netCost, iva: ivaDebit, ivaCredit, ivaPayable, profit, utility, fuel, net };
}

function normalizeSalesArray(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.map(s => {
    const str = String(s.date || '');
    const matchMonth = str.match(/(\d{2})[-/](\d{4})/);
    const matchDay = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
    const monthKey = s.monthKey || (matchMonth ? `${matchMonth[1]}-${matchMonth[2]}` : '');
    const isoDate = s.isoDate || (matchDay ? `${matchDay[3]}-${matchDay[2]}-${matchDay[1]}` : '');
    return {
      ...s,
      isoDate,
      monthKey,
      cashier: s.cashier || 'Sin asignar',
      method: s.method || 'Efectivo',
      ...computeSaleAccounting(s.total, s.cost)
    };
  });
}

function ensureUsers(arr) {
  return (Array.isArray(arr) && arr.length) ? arr : deepClone(DEFAULT_USERS);
}

/* === STORAGE & FIREBASE SYNC === */
function saveLocal(markDirty = false) {
  if (markDirty) isDirty = true;
  const payload = { ...state, _dirty: isDirty, _lastSyncedAt: lastSyncedAt, _savedAt: new Date().toISOString() };
  localStorage.setItem(LOCAL_KEY, JSON.stringify(payload));
}

function loadLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY) || localStorage.getItem('oropel_pos_live_v9') || localStorage.getItem('oropel_pos_live_v8');
    if (raw) {
      const parsed = JSON.parse(raw);
      isDirty = Boolean(parsed._dirty);
      lastSyncedAt = parsed._lastSyncedAt || null;
      state = {
        ...deepClone(EMPTY_STATE),
        ...parsed,
        config: { ...EMPTY_STATE.config, ...(parsed.config || {}) },
        shift: { ...EMPTY_STATE.shift, ...(parsed.shift || {}) },
        users: ensureUsers(parsed.users)
      };
      state.sales = normalizeSalesArray(state.sales);
    }
  } catch (e) {}
}

function mergeById(localArr, remoteArr, idKey = 'id') {
  const map = new Map();
  (Array.isArray(remoteArr) ? remoteArr : []).forEach(item => {
    if (item && item[idKey] !== undefined) map.set(String(item[idKey]), item);
  });
  (Array.isArray(localArr) ? localArr : []).forEach(item => {
    if (item && item[idKey] !== undefined) map.set(String(item[idKey]), item);
  });
  return Array.from(map.values());
}

function updateSyncStatus(msg) {
  const el = document.getElementById('fb-status');
  if (!el) return;
  const tag = isDirty ? ' · [PENDIENTE]' : '';
  el.textContent = msg + tag;
}

async function pushState(showToast = false) {
  state.sales = normalizeSalesArray(state.sales);
  saveLocal(true);
  if (!navigator.onLine) {
    updateSyncStatus('Sin internet · local');
    if (showToast) await openSwal({ icon: 'info', title: 'Sin conexión', text: 'Guardado localmente. Subirá al volver internet.' });
    return;
  }
  isSyncing = true;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    let remote = null;
    try {
      const g = await fetch(endpoint(), { signal: ctrl.signal });
      if (g.ok) remote = await g.json();
    } catch (_) {}

    const mergedState = remote && typeof remote === 'object' ? {
      ...deepClone(EMPTY_STATE),
      ...remote,
      ...state,
      config: { ...EMPTY_STATE.config, ...(remote.config || {}), ...(state.config || {}) },
      shift: { ...EMPTY_STATE.shift, ...(remote.shift || {}), ...(state.shift || {}) },
      users: ensureUsers(mergeById(state.users, remote.users)),
      families: mergeById(state.families, remote.families),
      products: mergeById(state.products, remote.products),
      movements: mergeById(state.movements, remote.movements),
      sales: normalizeSalesArray(mergeById(state.sales, remote.sales)).sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0))
    } : state;

    const res = await fetch(endpoint(), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...mergedState, updatedAt: new Date().toISOString() }),
      signal: ctrl.signal
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    state = mergedState;
    isDirty = false;
    lastSyncedAt = new Date().toLocaleTimeString('es-CL');
    saveLocal(false);
    renderPage();
    updateSyncStatus('Firebase OK · ' + lastSyncedAt);
    if (showToast) await openSwal({ icon: 'success', title: 'Guardado en Firebase', timer: 1000, showConfirmButton: false });
  } catch (err) {
    updateSyncStatus('Local (pendiente) · ' + (err.name === 'AbortError' ? 'timeout' : err.message));
    if (showToast) await openSwal({ icon: 'warning', title: 'Guardado local', text: 'No se pudo contactar Firebase; tus datos están seguros aquí.' });
  } finally {
    clearTimeout(timer);
    isSyncing = false;
  }
}

async function pullState(showToast = false) {
  if (isModalOpen || isSyncing) return;
  if (!navigator.onLine) {
    updateSyncStatus('Sin internet · local');
    return;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(endpoint(), { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data && typeof data === 'object') {
      const remoteSales = normalizeSalesArray(data.sales);
      const mergedSales = isDirty
        ? normalizeSalesArray(mergeById(state.sales, remoteSales)).sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0))
        : remoteSales;
      state = {
        ...deepClone(EMPTY_STATE),
        ...data,
        config: { ...EMPTY_STATE.config, ...(data.config || {}) },
        shift: { ...EMPTY_STATE.shift, ...(data.shift || {}) },
        users: ensureUsers(isDirty ? mergeById(state.users, data.users) : data.users),
        families: isDirty ? mergeById(state.families, data.families) : (Array.isArray(data.families) ? data.families : state.families),
        products: isDirty ? mergeById(state.products, data.products) : (Array.isArray(data.products) ? data.products : state.products),
        movements: isDirty ? mergeById(state.movements, data.movements) : (Array.isArray(data.movements) ? data.movements : state.movements),
        sales: mergedSales
      };
      saveLocal(isDirty);
      renderPage();
      updateSyncStatus('Firebase en línea · ' + new Date().toLocaleTimeString('es-CL'));
      if (showToast) await openSwal({ icon: 'success', title: 'Datos actualizados', timer: 1000, showConfirmButton: false });
    }
  } catch (err) {
    updateSyncStatus('Respaldo local activo');
  } finally {
    clearTimeout(timer);
  }
}

async function openSwal(opts) {
  isModalOpen = true;
  try {
    if (typeof Swal === 'undefined' || !Swal.fire) {
      const msg = (opts.title || '') + (opts.text ? '\n' + opts.text : '');
      if (opts.showCancelButton) return { isConfirmed: confirm(msg || '¿Confirmar?') };
      alert(msg || 'Listo');
      return { isConfirmed: true };
    }
    return await Swal.fire({ ...opts });
  } finally {
    isModalOpen = false;
  }
}

/* === GESTIÓN DE VENDEDORES (desde Productos / Login) === */
async function openAddUserModal() {
  const r = await openSwal({
    title: 'Nuevo Vendedor',
    html: `
      <div class="space-y-2 text-left text-sm">
        <input id="u-name" class="swal2-input m-0 w-full" placeholder="Nombre del vendedor (ej: Camila)" />
        <input id="u-pin" type="password" inputmode="numeric" maxlength="6" class="swal2-input m-0 w-full" placeholder="PIN de 4 dígitos" />
        <select id="u-role" class="swal2-select m-0 w-full">
          <option value="cashier">Vendedor / Caja</option>
          <option value="admin">Administrador</option>
        </select>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Crear vendedor'
  });
  if (!r.isConfirmed) return;
  const name = document.getElementById('u-name').value.trim();
  const pin = document.getElementById('u-pin').value.trim();
  const role = document.getElementById('u-role').value;
  if (!name || !pin) return;
  state.users = ensureUsers(state.users);
  state.users.push({ id: 'u_' + Date.now(), name, pin, role });
  saveLocal(true);
  renderPage();
  pushState(true);
}

async function deleteUser(id) {
  state.users = ensureUsers(state.users);
  if (state.users.length <= 1) {
    return openSwal({ icon: 'warning', title: 'Debe quedar al menos 1 usuario' });
  }
  const r = await openSwal({ icon: 'warning', title: '¿Eliminar vendedor?', showCancelButton: true, confirmButtonText: 'Eliminar' });
  if (!r.isConfirmed) return;
  state.users = state.users.filter(u => u.id !== id);
  saveLocal(true);
  renderPage();
  pushState(true);
}

/* === TECLADO NUMÉRICO Y CARRITO === */
function updateKeypadUI() {
  const el = document.getElementById('keypad-buffer');
  if (el) el.textContent = keypadBuffer || '—';
}
function keypadPress(val) {
  if (keypadBuffer.length > 7) return;
  keypadBuffer += val;
  updateKeypadUI();
}
function keypadClear() { keypadBuffer = ''; updateKeypadUI(); }
function keypadQtyStep(delta) {
  if (!cart.length) return;
  cart[cart.length - 1].qty = Math.max(1, cart[cart.length - 1].qty + delta);
  renderCart();
}
function keypadSetQty() {
  if (!cart.length || !keypadBuffer) return;
  const qty = parseInt(keypadBuffer, 10);
  if (qty > 0) {
    cart[cart.length - 1].qty = qty;
    keypadClear();
    renderCart();
  }
}
function voidLastItem() { if (!cart.length) return; cart.pop(); renderCart(); }
function clearCart() { cart = []; keypadClear(); renderCart(); }

function setPaymentMethod(method) {
  selectedPaymentMethod = method;
  const mini = document.getElementById('pos-mini-method');
  if (mini) mini.textContent = method;
  ['Efectivo', 'Débito', 'Transferencia'].forEach(m => {
    const key = m.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const btn = document.getElementById('pay-method-' + key);
    if (btn) {
      btn.className = (m === method)
        ? 'btn-gloss btn-blue py-2.5 px-2 text-xs uppercase ring-2 ring-sky-900'
        : 'btn-gloss btn-gray py-2.5 px-2 text-xs uppercase';
    }
    const mBtn = document.getElementById('mob-pay-' + key);
    if (mBtn) {
      mBtn.className = (m === method)
        ? 'py-1.5 rounded-lg text-xs font-bold bg-sky-600 text-white border border-sky-700'
        : 'py-1.5 rounded-lg text-xs font-bold bg-slate-200 text-slate-800 border border-slate-300';
    }
  });
}

function getProductHotkey(product, index) {
  if (product.key) return String(product.key).toUpperCase();
  return HOTKEY_SLOTS[index] || '';
}

function addToCart(id) {
  const p = (state.products || []).find(x => String(x.id) === String(id));
  if (!p) return;
  const ex = cart.find(c => String(c.id) === String(id));
  if (ex) ex.qty += 1;
  else cart.push({ id: p.id, name: p.name, price: p.price, cost: p.cost, qty: 1 });
  const card = document.querySelector(`[data-prod-id="${id}"]`);
  if (card) { card.classList.add('is-pressed'); setTimeout(() => card.classList.remove('is-pressed'), 140); }
  renderCart();
}

function renderCart() {
  const el = document.getElementById('cart-items');
  const total = cart.reduce((s, c) => s + c.price * c.qty, 0);
  const itemCount = cart.reduce((s, c) => s + c.qty, 0);
  if (el) {
    el.innerHTML = cart.map((c, i) => `
      <div class="flex justify-between items-center py-1 px-1 hover:bg-slate-50">
        <div class="truncate pr-2"><span class="font-bold text-sky-800">${c.qty}x</span> ${c.name}</div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="font-bold">${clp(c.price * c.qty)}</span>
          <button onclick="cart.splice(${i},1);renderCart()" class="text-rose-600 font-bold px-1">✕</button>
        </div>
      </div>
    `).join('') || '<p class="text-slate-400 text-center py-6">Ticket vacío</p>';
  }
  const acc = computeSaleAccounting(total, 0);
  const setTxt = (id, txt) => { const node = document.getElementById(id); if (node) node.textContent = txt; };
  setTxt('cart-net', clp(acc.netSales));
  setTxt('cart-iva', clp(acc.iva));
  setTxt('cart-total', clp(total));
  setTxt('lcd-total', clp(total));
  setTxt('lcd-items-count', `${itemCount} ${itemCount === 1 ? 'ítem' : 'ítems'}`);
  setTxt('mob-cobrar-btn', '✅ COBRAR ' + clp(total));
  setTxt('mob-ticket-toggle', '🧾 Ticket (' + itemCount + ')');
}

function calcChangeBreakdownCLP(amount) {
  let rem = Math.max(0, Math.round(amount));
  const denoms = [20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10];
  const parts = [];
  for (const d of denoms) {
    const count = Math.floor(rem / d);
    if (count > 0) { parts.push(`${count}x ${clp(d)}`); rem -= count * d; }
  }
  return parts.join(' · ') || 'Sin vuelto';
}

function setPayAmount(val, total) {
  const inp = document.getElementById('pay-amount');
  if (!inp) return;
  inp.value = val;
  updateChangePreview(total);
}

function updateChangePreview(total) {
  const paid = Number(document.getElementById('pay-amount')?.value) || 0;
  const diff = paid - total;
  const box = document.getElementById('change-preview');
  if (!box) return;
  if (diff >= 0) {
    box.className = 'p-3 rounded-lg bg-emerald-50 border border-emerald-400 text-center';
    box.innerHTML = `<div class="text-xs text-emerald-800 font-bold">VUELTO</div><div class="text-2xl font-black text-emerald-700">${clp(diff)}</div><div class="text-[11px] text-emerald-700">${calcChangeBreakdownCLP(diff)}</div>`;
  } else {
    box.className = 'p-3 rounded-lg bg-rose-50 border border-rose-400 text-center';
    box.innerHTML = `<div class="text-xs text-rose-700 font-bold">FALTA DINERO</div><div class="text-2xl font-black text-rose-700">${clp(Math.abs(diff))}</div>`;
  }
}

async function cobrarTicket() {
  if (!cart.length) return;
  const session = currentSession || getSession() || { name: 'Sin asignar', userId: '' };
  const total = cart.reduce((s, c) => s + c.price * c.qty, 0);
  const cost = cart.reduce((s, c) => s + (c.cost || 0) * c.qty, 0);
  const itemsSnapshot = cart.map(c => ({ ...c }));
  let paidAmount = total;

  if (selectedPaymentMethod === 'Efectivo') {
    const prefill = keypadBuffer && Number(keypadBuffer) >= total ? Number(keypadBuffer) : total;
    const quickBills = [total, 1000, 2000, 5000, 10000, 20000, 50000]
      .filter((v, i, arr) => v >= total && arr.indexOf(v) === i).slice(0, 6);
    const r = await openSwal({
      title: `Cobrar ${clp(total)} (Efectivo)`,
      html: `
        <div class="space-y-3 text-sm">
          <div class="text-xs text-slate-600">Vendedor: <b>${session.name}</b></div>
          <div class="flex flex-wrap gap-1.5 justify-center">
            ${quickBills.map(b => `<button type="button" onclick="setPayAmount(${b}, ${total})" class="px-2.5 py-1.5 rounded bg-slate-200 hover:bg-slate-300 text-xs font-bold">${b === total ? 'Exacto' : clp(b)}</button>`).join('')}
          </div>
          <input id="pay-amount" type="number" inputmode="numeric" value="${prefill}" oninput="updateChangePreview(${total})" class="swal2-input m-0 w-full text-center text-lg font-bold" />
          <div id="change-preview" class="p-3 rounded-lg bg-emerald-50 border border-emerald-400 text-center">
            <div class="text-xs text-emerald-800 font-bold">VUELTO</div>
            <div class="text-2xl font-black text-emerald-700">${clp(prefill - total)}</div>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Confirmar Cobro',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#16a34a',
      preConfirm: () => {
        const val = Number(document.getElementById('pay-amount').value) || 0;
        if (val < total) { Swal.showValidationMessage(`Debe ser al menos ${clp(total)}`); return false; }
        return val;
      }
    });
    if (!r.isConfirmed) return;
    paidAmount = r.value;
  }

  const changeAmount = selectedPaymentMethod === 'Efectivo' ? (paidAmount - total) : 0;
  const acc = computeSaleAccounting(total, cost);
  const parts = getDateParts(new Date());
  const sale = {
    id: Math.floor(100000 + Math.random() * 900000),
    date: parts.display,
    isoDate: parts.isoDate,
    monthKey: parts.monthKey,
    cashier: session.name,
    cashierId: session.userId || '',
    method: selectedPaymentMethod,
    status: 'ACTIVA',
    paidAmount,
    changeAmount,
    items: itemsSnapshot,
    ...acc,
    note: itemsSnapshot.map(c => `${c.qty}x ${c.name}`).join(' | ')
  };

  state.sales.unshift(sale);
  itemsSnapshot.forEach(c => {
    const p = state.products.find(x => String(x.id) === String(c.id));
    if (p) p.stock = Math.max(0, (Number(p.stock) || 0) - c.qty);
  });
  cart = [];
  keypadClear();
  saveLocal(true);
  renderPage();
  pushState(false);

  await openSwal({
    icon: 'success',
    title: `Cobro registrado (${selectedPaymentMethod})`,
    html: `<div class="text-sm">Vendedor: <b>${sale.cashier}</b><br/>Total: <b>${clp(total)}</b><br/>Pagó con: <b>${clp(paidAmount)}</b><br/><div class="text-xl text-emerald-700 font-black mt-1">Vuelto: ${clp(changeAmount)}</div></div>`,
    timer: 2200,
    confirmButtonText: 'Listo'
  });

  if (document.getElementById('auto-print-bt')?.checked) await printSaleTicket(sale);
}

/* === PRODUCTOS Y FAMILIAS === */
async function openAddFamilyModal() {
  const r = await openSwal({
    title: 'Nueva Familia',
    html: `<input id="fam-name" class="swal2-input" placeholder="Nombre (ej: Helados)" /><input id="fam-icon" class="swal2-input" placeholder="Emoji" value="🍨" />`,
    showCancelButton: true, confirmButtonText: 'Crear'
  });
  if (!r.isConfirmed) return;
  const name = document.getElementById('fam-name').value.trim();
  const icon = document.getElementById('fam-icon').value.trim() || '📦';
  if (!name) return;
  state.families.push({ id: 'fam_' + Date.now(), name, icon });
  saveLocal(true); renderPage(); pushState(true);
}

async function deleteFamily(id) {
  const r = await openSwal({ icon: 'warning', title: '¿Eliminar familia?', showCancelButton: true, confirmButtonText: 'Eliminar' });
  if (!r.isConfirmed) return;
  state.families = (state.families || []).filter(f => f.id !== id);
  if (selectedFamily === id) selectedFamily = 'ALL';
  saveLocal(true); renderPage(); pushState(true);
}

async function openAddProductModal(prefillBarcode = "") {
  const opts = (state.families || []).map(f => `<option value="${f.id}">${f.icon || ''} ${f.name}</option>`).join('');
  const nextSlot = HOTKEY_SLOTS[state.products.length] || '';
  const r = await openSwal({
    title: 'Nuevo Producto',
    html: `
      <div class="space-y-2 text-left text-sm">
        <input id="p-name" class="swal2-input m-0 w-full" placeholder="Nombre producto" />
        <select id="p-fam" class="swal2-select m-0 w-full">${opts}</select>
        <input id="p-price" type="number" class="swal2-input m-0 w-full" placeholder="Precio venta IVA incl. ($)" />
        <input id="p-cost" type="number" class="swal2-input m-0 w-full" placeholder="Costo unitario IVA incl. ($)" />
        <input id="p-stock" type="number" class="swal2-input m-0 w-full" placeholder="Stock inicial" value="20" />
        <input id="p-key" class="swal2-input m-0 w-full" maxlength="2" value="${nextSlot}" placeholder="Tecla rápida" />
        <div class="flex gap-1.5 items-center">
          <input id="p-barcode" class="swal2-input m-0 flex-1" value="${String(prefillBarcode || '').replace(/"/g, '&quot;')}" placeholder="Código de barra (pistola o cámara)" />
          <button type="button" onclick="openBarcodeScanner('input', 'p-barcode')" class="px-3 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shrink-0">📷</button>
        </div>
      </div>
    `,
    showCancelButton: true, confirmButtonText: 'Guardar'
  });
  if (!r.isConfirmed) return;
  const name = document.getElementById('p-name').value.trim();
  const familyId = document.getElementById('p-fam').value;
  const price = Number(document.getElementById('p-price').value) || 0;
  const cost = Number(document.getElementById('p-cost').value) || 0;
  const stock = Number(document.getElementById('p-stock').value) || 0;
  const key = document.getElementById('p-key').value.trim().toUpperCase();
  const barcode = (document.getElementById('p-barcode')?.value || '').trim();
  if (!name || price <= 0) return;
  state.products.push({ id: 'p_' + Date.now(), key, barcode, name, familyId, price, cost, stock });
  saveLocal(true); renderPage(); pushState(true);
}

async function openEditProductModal(id) {
  const p = (state.products || []).find(x => String(x.id) === String(id));
  if (!p) return;
  const opts = (state.families || []).map(f => `<option value="${f.id}" ${f.id === p.familyId ? 'selected' : ''}>${f.icon || ''} ${f.name}</option>`).join('');
  const r = await openSwal({
    title: 'Editar Producto',
    showDenyButton: true, denyButtonText: 'Eliminar',
    showCancelButton: true, confirmButtonText: 'Guardar',
    html: `
      <div class="space-y-2 text-left text-sm">
        <input id="ep-name" class="swal2-input m-0 w-full" value="${p.name}" placeholder="Nombre" />
        <select id="ep-fam" class="swal2-select m-0 w-full">${opts}</select>
        <input id="ep-price" type="number" class="swal2-input m-0 w-full" value="${p.price}" placeholder="Precio venta" />
        <input id="ep-cost" type="number" class="swal2-input m-0 w-full" value="${p.cost || 0}" placeholder="Costo unitario" />
        <input id="ep-stock" type="number" class="swal2-input m-0 w-full" value="${p.stock || 0}" placeholder="Stock" />
        <input id="ep-key" class="swal2-input m-0 w-full" maxlength="2" value="${p.key || ''}" placeholder="Tecla rápida" />
        <div class="flex gap-1.5 items-center">
          <input id="ep-barcode" class="swal2-input m-0 flex-1" value="${p.barcode || ''}" placeholder="Código de barra" />
          <button type="button" onclick="openBarcodeScanner('input', 'ep-barcode')" class="px-3 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shrink-0">📷</button>
        </div>
      </div>
    `
  });
  if (r.isDenied) {
    state.products = state.products.filter(x => String(x.id) !== String(id));
    saveLocal(true); renderPage(); pushState(true); return;
  }
  if (!r.isConfirmed) return;
  p.name = document.getElementById('ep-name').value.trim() || p.name;
  p.familyId = document.getElementById('ep-fam').value;
  p.price = Number(document.getElementById('ep-price').value) || p.price;
  p.cost = Number(document.getElementById('ep-cost').value) || 0;
  p.stock = Math.max(0, Number(document.getElementById('ep-stock').value) || 0);
  p.key = document.getElementById('ep-key').value.trim().toUpperCase();
  p.barcode = (document.getElementById('ep-barcode')?.value || '').trim();
  saveLocal(true); renderPage(); pushState(true);
}

/* === CAJA, MOVIMIENTOS E HISTORIAL === */
async function editOpeningCashModal() {
  const current = Number(state.shift?.openingCash ?? state.config?.openingCash ?? 6000);
  const res = await openSwal({
    title: 'Fondo Inicial de Caja',
    html: `<input id="open-cash-input" type="number" class="swal2-input" value="${current}" />`,
    showCancelButton: true, confirmButtonText: 'Guardar Fondo',
    preConfirm: () => Number(document.getElementById('open-cash-input').value) || 0
  });
  if (!res.isConfirmed) return;
  state.shift = { ...(state.shift || {}), openingCash: res.value };
  state.config = { ...(state.config || {}), openingCash: res.value };
  saveLocal(true); renderPage(); pushState(true);
}

async function toggleVoid(id) {
  const s = (state.sales || []).find(x => String(x.id) === String(id));
  if (!s) return;
  const nextStatus = s.status === 'ANULADA' ? 'ACTIVA' : 'ANULADA';
  const r = await openSwal({
    icon: 'warning',
    title: nextStatus === 'ANULADA' ? `¿Anular Ticket #${s.id}?` : `¿Reactivar Ticket #${s.id}?`,
    showCancelButton: true, confirmButtonText: 'Confirmar'
  });
  if (!r.isConfirmed) return;
  const delta = nextStatus === 'ANULADA' ? 1 : -1;
  if (Array.isArray(s.items)) {
    s.items.forEach(c => {
      const p = state.products.find(x => String(x.id) === String(c.id));
      if (p) p.stock = Math.max(0, (Number(p.stock) || 0) + (c.qty * delta));
    });
  }
  s.status = nextStatus;
  saveLocal(true); renderPage(); pushState(false);
}

async function addMovement() {
  const type = document.getElementById('mv-type').value;
  const amount = Number(document.getElementById('mv-amount').value) || 0;
  const note = document.getElementById('mv-note').value.trim() || (type === 'IN' ? 'Ingreso' : 'Retiro');
  if (amount <= 0) return;
  const who = currentSession?.name || 'Caja 1';
  state.movements.unshift({ id: 'mv_' + Date.now(), time: new Date().toLocaleTimeString('es-CL'), cashier: who, type, note, amount });
  document.getElementById('mv-amount').value = '';
  document.getElementById('mv-note').value = '';
  saveLocal(true); renderPage(); pushState(false);
}

async function cerrarCajaModal() {
  const cashSales = (state.sales || []).filter(s => s.status !== 'ANULADA' && (s.method || 'Efectivo') === 'Efectivo').reduce((a, b) => a + (Number(b.total) || 0), 0);
  const movIn = (state.movements || []).filter(m => m.type === 'IN').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const movOut = (state.movements || []).filter(m => m.type === 'OUT').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const opening = Number(state.shift?.openingCash ?? state.config?.openingCash ?? 6000);
  const expected = opening + cashSales + movIn - movOut;
  const who = currentSession?.name || 'Caja 1';
  const r = await openSwal({
    title: 'Cerrar Caja (Efectivo)',
    html: `<p class="text-sm">Responsable: <b>${who}</b><br/>Esperado en cajón: <b>${clp(expected)}</b></p><input id="close-cash" type="number" class="swal2-input" value="${expected}" />`,
    showCancelButton: true, confirmButtonText: 'Registrar Cierre'
  });
  if (!r.isConfirmed) return;
  const counted = Number(document.getElementById('close-cash').value) || 0;
  state.movements.unshift({
    id: 'mv_' + Date.now(), time: new Date().toLocaleTimeString('es-CL'), cashier: who, type: 'OUT',
    note: `Cierre caja (${who} · contado ${clp(counted)}, diff ${clp(counted - expected)})`, amount: counted
  });
  saveLocal(true); renderPage(); pushState(true);
}

/* === IMPRESORA BT 58mm === */
async function connectBluetoothPrinter() {
  if (!navigator.bluetooth) return openSwal({ icon: 'info', title: 'Web Bluetooth no disponible', text: 'Usa Chrome/Edge en Android o PC.' });
  try {
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455']
    });
    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();
    for (const srv of services) {
      const chars = await srv.getCharacteristics();
      const writable = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
      if (writable) { btCharacteristic = writable; break; }
    }
    if (btCharacteristic) {
      const btn = document.getElementById('bt-btn');
      if (btn) btn.textContent = 'BT OK';
      await openSwal({ icon: 'success', title: 'Impresora conectada', text: device.name || '58mm' });
    }
  } catch (err) {
    await openSwal({ icon: 'error', title: 'Error Bluetooth', text: err.message });
  }
}

function buildEscPos58mm(sale) {
  const enc = new TextEncoder();
  const acc = computeSaleAccounting(sale.total, sale.cost);
  const paid = Number(sale.paidAmount) || acc.total;
  const change = Number(sale.changeAmount) || Math.max(0, paid - acc.total);
  return enc.encode([
    '\x1b\x40', '\x1b\x61\x01', 'OROPEL\n', 'Ticket #' + sale.id + '\n', sale.date + '\n',
    'Atendio: ' + (sale.cashier || 'Caja') + '\n',
    'Medio: ' + (sale.method || 'Efectivo') + '\n', '--------------------------------\n', '\x1b\x61\x00',
    (sale.note || 'Venta POS') + '\n', '--------------------------------\n',
    'Neto: ' + clp(acc.netSales) + '\n', 'IVA 19%: ' + clp(acc.iva) + '\n', 'TOTAL: ' + clp(acc.total) + '\n',
    'PAGO CON: ' + clp(paid) + '\n', 'VUELTO: ' + clp(change) + '\n', 'Gracias por su compra!\n\n\n'
  ].join(''));
}

async function printSaleTicket(sale) {
  if (!sale) return;
  const acc = computeSaleAccounting(sale.total, sale.cost);
  const paid = Number(sale.paidAmount) || acc.total;
  const change = Number(sale.changeAmount) || Math.max(0, paid - acc.total);
  if (btCharacteristic) {
    try {
      const data = buildEscPos58mm(sale);
      for (let i = 0; i < data.length; i += 180) {
        const chunk = data.slice(i, i + 180);
        if (btCharacteristic.properties.writeWithoutResponse) await btCharacteristic.writeValueWithoutResponse(chunk);
        else await btCharacteristic.writeValue(chunk);
      }
      return;
    } catch (e) { btCharacteristic = null; }
  }
  const area = document.getElementById('ticket-print-area');
  if (!area) return;
  area.innerHTML = `
    <div style="text-align:center;font-weight:bold;">OROPEL</div>
    <div style="text-align:center;">Ticket #${sale.id}</div>
    <div style="text-align:center;">${sale.date}</div>
    <div style="text-align:center;">Atendió: ${sale.cashier || 'Caja'}</div>
    <div style="text-align:center;">Medio: ${sale.method || 'Efectivo'}</div>
    <hr/>
    <div>${(sale.note || 'Venta POS').replace(/\|/g, '<br/>')}</div>
    <hr/>
    <div style="display:flex;justify-content:space-between;font-size:10px;"><span>Neto</span><span>${clp(acc.netSales)}</span></div>
    <div style="display:flex;justify-content:space-between;font-size:10px;"><span>IVA (19% incl.)</span><span>${clp(acc.iva)}</span></div>
    <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>TOTAL</span><span>${clp(acc.total)}</span></div>
    <div style="display:flex;justify-content:space-between;font-size:10px;margin-top:2px;"><span>Paga con</span><span>${clp(paid)}</span></div>
    <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>VUELTO</span><span>${clp(change)}</span></div>
  `;
  area.classList.remove('hidden');
  window.print();
  setTimeout(() => area.classList.add('hidden'), 600);
}

function printLastSale() { if (state.sales?.length) printSaleTicket(state.sales[0]); }

/* === EXPORTACIÓN CSV / JSON === */
function exportCSV() {
  const header = ['ID','Fecha','Vendedor','Medio','Estado','TotalBruto','PagoCon','Vuelto','VentaNeta','IVADebito','CostoBruto','CostoNeto','IVACredito','IVAPagar','MargenNeto','Luz20','Petroleo20','Libre60','Nota'];
  const rows = (state.sales || []).map(s => {
    const acc = computeSaleAccounting(s.total, s.cost);
    const paid = Number(s.paidAmount) || acc.total;
    const change = Number(s.changeAmount) || Math.max(0, paid - acc.total);
    return [s.id, s.date, s.cashier || '', s.method || 'Efectivo', s.status, acc.total, paid, change, acc.netSales, acc.iva, acc.cost, acc.netCost, acc.ivaCredit, acc.ivaPayable, acc.profit, acc.utility, acc.fuel, acc.net, s.note || ''];
  });
  const csv = [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'ventas_oropel_v12.csv';
  a.click();
}

function exportJSON() {
  const blob = new Blob([JSON.stringify({ ...state, _dirty: isDirty, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `respaldo_oropel_${getDateParts().isoDate}.json`;
  a.click();
}

function triggerImportJSON() { document.getElementById('json-import-input')?.click(); }

async function importJSON(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    state = {
      ...deepClone(EMPTY_STATE), ...data,
      config: { ...EMPTY_STATE.config, ...(data.config || {}) },
      shift: { ...EMPTY_STATE.shift, ...(data.shift || {}) },
      users: ensureUsers(data.users),
      sales: normalizeSalesArray(data.sales)
    };
    saveLocal(true); renderPage();
    await openSwal({ icon: 'success', title: 'Respaldo restaurado', text: 'Pulsa Guardar FB cuando tengas conexión.' });
  } catch (e) {
    await openSwal({ icon: 'error', title: 'Archivo inválido', text: e.message });
  } finally { event.target.value = ''; }
}

/* === RENDERIZADORES POR PÁGINA === */
function matchesMonth(sale, filter) {
  if (filter === 'ALL') return true;
  if (sale.monthKey) return sale.monthKey === filter;
  return String(sale.date || '').includes(filter);
}

function renderPosFamilies() {
  const el = document.getElementById('pos-family-tabs');
  if (!el) return;
  const tabs = [{ id: 'ALL', name: 'Todas', icon: '📦' }, ...(state.families || [])];
  el.innerHTML = tabs.map(f => `
    <button onclick="selectedFamily='${f.id}';renderPosFamilies();renderPosProducts()"
      class="btn-gloss ${selectedFamily === f.id ? 'btn-orange ring-2 ring-amber-800' : 'btn-gray'} px-2.5 py-1.5 text-xs whitespace-nowrap shrink-0">
      ${f.icon || ''} ${f.name}
    </button>
  `).join('');
}

function renderPosProducts() {
  const grid = document.getElementById('pos-products-grid');
  if (!grid) return;
  const q = (document.getElementById('prod-search')?.value || '').toLowerCase();
  const list = (state.products || []).filter(p =>
    (selectedFamily === 'ALL' || p.familyId === selectedFamily) &&
    (String(p.name || '').toLowerCase().includes(q) || String(p.barcode || '').toLowerCase().includes(q))
  );
  grid.innerHTML = list.map((p, idx) => {
    const hk = getProductHotkey(p, idx);
    const colorCls = COLOR_CLASSES[idx % COLOR_CLASSES.length];
    return `
      <button type="button" data-prod-id="${p.id}" onclick="addToCart('${p.id}')"
        class="btn-gloss ${colorCls} p-2.5 min-h-[78px] flex flex-col justify-between text-left">
        <div class="flex justify-between items-start gap-1 w-full">
          <span class="text-xs sm:text-sm font-black leading-tight">${p.name}</span>
          ${hk ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono">${hk}</span>` : ''}
        </div>
        <div class="flex justify-between items-end w-full mt-1.5 font-mono">
          <span class="text-xs sm:text-sm font-black">${clp(p.price)}</span>
          <span class="text-[10px] opacity-80">STK:${p.stock}</span>
        </div>
      </button>
    `;
  }).join('') || '<p class="col-span-full text-center text-slate-500 text-xs py-10">No hay productos. Agrégalos en <b>Productos</b>.</p>';
}

function renderProductsManagement() {
  const famEl = document.getElementById('manage-families-list');
  if (famEl) {
    famEl.innerHTML = (state.families || []).map(f => `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
        <span class="font-bold">${f.icon || ''} ${f.name}</span>
        <button onclick="deleteFamily('${f.id}')" class="px-2 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold">Eliminar</button>
      </div>
    `).join('') || '<p class="text-xs text-slate-400">Sin familias creadas.</p>';
  }

  const usersEl = document.getElementById('manage-users-list');
  if (usersEl) {
    usersEl.innerHTML = ensureUsers(state.users).map(u => `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
        <div><span class="font-bold">👤 ${u.name}</span> <span class="text-[10px] text-slate-500 uppercase">(${u.role})</span></div>
        <button onclick="deleteUser('${u.id}')" class="px-2 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold">Eliminar</button>
      </div>
    `).join('');
  }

  const tbody = document.getElementById('mgmt-products-tbody');
  if (tbody) {
    const famMap = new Map((state.families || []).map(f => [f.id, f.name]));
    const q = (document.getElementById('mgmt-prod-search')?.value || '').toLowerCase();
    const rows = (state.products || []).filter(p => (String(p.name || '').toLowerCase().includes(q) || String(p.barcode || '').toLowerCase().includes(q)));
    tbody.innerHTML = rows.map(p => `
      <tr class="hover:bg-slate-50">
        <td class="py-1.5 px-2 font-mono font-bold text-sky-700">${p.key || '—'}</td>
        <td class="px-2 font-mono text-[11px] text-slate-600">${p.barcode || '—'}</td>
        <td class="px-2 font-bold">${p.name}</td>
        <td class="px-2 text-slate-600">${famMap.get(p.familyId) || '—'}</td>
        <td class="px-2 text-right font-mono font-bold text-emerald-700">${clp(p.price)}</td>
        <td class="px-2 text-right font-mono text-slate-600">${clp(p.cost || 0)}</td>
        <td class="px-2 text-right font-mono">${p.stock ?? 0}</td>
        <td class="px-2 text-right">
          <button onclick="openEditProductModal('${p.id}')" class="px-2 py-0.5 rounded bg-sky-100 hover:bg-sky-200 text-sky-800 font-bold">Editar</button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="8" class="text-center py-6 text-slate-400">Sin productos.</td></tr>';
  }
}

function renderHistoryPage() {
  const mFilterEl = document.getElementById('month-filter');
  if (!mFilterEl) return;
  const mFilter = mFilterEl.value;
  const filteredSales = (state.sales || []).filter(s => matchesMonth(s, mFilter));
  const active = filteredSales.filter(s => s.status !== 'ANULADA');
  const todayIso = getDateParts(new Date()).isoDate;
  const todaySales = active.filter(s => s.isoDate === todayIso);

  const totalSales = active.reduce((a, b) => a + (Number(b.total) || 0), 0);
  const totalCost = active.reduce((a, b) => a + (Number(b.cost) || 0), 0);
  const todayTotal = todaySales.reduce((a, b) => a + (Number(b.total) || 0), 0);

  const netSales = Math.round(totalSales / (1 + IVA_RATE));
  const ivaDebit = totalSales - netSales;
  const netCost = Math.round(totalCost / (1 + IVA_RATE));
  const ivaCredit = totalCost - netCost;
  const ivaPayable = ivaDebit - ivaCredit;
  const accountingMargin = netSales - netCost;
  const rawDiff = totalSales - totalCost;
  const utilAmt = Math.round(accountingMargin * 0.20);
  const fuelAmt = Math.round(accountingMargin * 0.20);
  const netAmt = accountingMargin - utilAmt - fuelAmt;

  const cashSales = (state.sales || []).filter(s => s.status !== 'ANULADA' && (s.method || 'Efectivo') === 'Efectivo').reduce((a, b) => a + (Number(b.total) || 0), 0);
  const movIn = (state.movements || []).filter(m => m.type === 'IN').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const movOut = (state.movements || []).filter(m => m.type === 'OUT').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const opening = Number(state.shift?.openingCash ?? state.config?.openingCash ?? 6000);
  const expected = opening + cashSales + movIn - movOut;

  const metaUtil = Number(state.config?.metaLuz || 30000);
  const metaFuel = Number(state.config?.metaPetroleo || 40000);
  const setTxt = (id, txt) => { const n = document.getElementById(id); if (n) n.textContent = txt; };

  setTxt('kpi-opening', clp(opening));
  setTxt('kpi-expected', `Esperado en cajón: ${clp(expected)}`);
  setTxt('kpi-today', clp(todayTotal));
  setTxt('kpi-today-count', `${todaySales.length} tickets activos hoy`);
  setTxt('kpi-sales', clp(totalSales));
  setTxt('kpi-tickets', `${active.length} tickets activos`);
  setTxt('kpi-cost', clp(totalCost));
  setTxt('kpi-cost-net', `Costo neto: ${clp(netCost)} · IVA créd.: ${clp(ivaCredit)}`);

  setTxt('dist-net-sales-card', clp(netSales));
  setTxt('dist-iva-payable', `IVA a pagar est.: ${clp(ivaPayable)}`);
  setTxt('dist-iva', clp(ivaDebit));
  setTxt('dist-iva-credit', `IVA crédito: ${clp(ivaCredit)}`);
  setTxt('dist-gross', clp(accountingMargin));
  setTxt('dist-gross-raw', `Bruta − Costo: ${clp(rawDiff)}`);
  setTxt('dist-util', clp(utilAmt));
  setTxt('dist-fuel', clp(fuelAmt));
  setTxt('dist-net', clp(netAmt));

  const pctU = Math.min(100, Math.round((utilAmt / metaUtil) * 100));
  const pctF = Math.min(100, Math.round((fuelAmt / metaFuel) * 100));
  const bu = document.getElementById('bar-util'); if (bu) bu.style.width = pctU + '%';
  const bf = document.getElementById('bar-fuel'); if (bf) bf.style.width = pctF + '%';
  setTxt('meta-util-txt', `${pctU}% de ${clp(metaUtil)}`);
  setTxt('meta-fuel-txt', `${pctF}% de ${clp(metaFuel)}`);

  // Resumen por vendedor
  const bySellerEl = document.getElementById('sales-by-seller');
  if (bySellerEl) {
    const sellerMap = new Map();
    active.forEach(s => {
      const k = s.cashier || 'Sin asignar';
      const cur = sellerMap.get(k) || { count: 0, total: 0 };
      cur.count += 1; cur.total += Number(s.total) || 0;
      sellerMap.set(k, cur);
    });
    bySellerEl.innerHTML = Array.from(sellerMap.entries()).map(([name, info]) => `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
        <span class="font-bold">👤 ${name}</span>
        <span class="font-mono"><b class="text-emerald-700">${clp(info.total)}</b> · ${info.count} ticket(s)</span>
      </div>
    `).join('') || '<p class="text-xs text-slate-400">Sin ventas activas.</p>';
  }

  const mvBody = document.getElementById('mv-tbody');
  if (mvBody) {
    mvBody.innerHTML = (state.movements || []).map(m => `
      <tr>
        <td class="py-1.5 px-2">${m.time}</td>
        <td class="px-2">${m.cashier || '—'}</td>
        <td class="px-2"><span class="px-1.5 py-0.5 rounded font-bold ${m.type === 'IN' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">${m.type}</span></td>
        <td class="px-2">${m.note}</td>
        <td class="px-2 text-right font-mono font-bold ${m.type === 'IN' ? 'text-emerald-700' : 'text-rose-700'}">${m.type === 'IN' ? '+' : '-'}${clp(m.amount)}</td>
      </tr>
    `).join('') || '<tr><td colspan="5" class="text-center py-4 text-slate-400">Sin movimientos</td></tr>';
  }

  const salesBody = document.getElementById('sales-tbody');
  if (salesBody) {
    salesBody.innerHTML = filteredSales.map(s => {
      const acc = computeSaleAccounting(s.total, s.cost);
      const paid = Number(s.paidAmount) || acc.total;
      const change = Number(s.changeAmount) || Math.max(0, paid - acc.total);
      return `
        <tr class="${s.status === 'ANULADA' ? 'opacity-50 line-through' : ''}">
          <td class="py-1.5 px-2 font-mono">${s.id}</td>
          <td class="px-2 whitespace-nowrap">${s.date}</td>
          <td class="px-2 font-bold text-sky-900 whitespace-nowrap">👤 ${s.cashier || '—'}</td>
          <td class="px-2">${s.method || 'Efectivo'}</td>
          <td class="px-2 font-bold ${s.status === 'ANULADA' ? 'text-rose-600' : 'text-emerald-700'}">${s.status}</td>
          <td class="px-2">${s.note || ''}</td>
          <td class="px-2 text-right text-sky-700">${clp(acc.netSales)}</td>
          <td class="px-2 text-right text-amber-700">${clp(acc.iva)}</td>
          <td class="px-2 text-right font-bold">${clp(acc.total)}</td>
          <td class="px-2 text-right whitespace-nowrap">${clp(paid)} / <span class="text-emerald-700 font-bold">${clp(change)}</span></td>
          <td class="px-2 text-right space-x-1 whitespace-nowrap">
            <button onclick="printSaleTicket(state.sales.find(x=>String(x.id)==='${s.id}'))" class="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-800 font-bold">Ticket</button>
            <button onclick="toggleVoid('${s.id}')" class="px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 font-bold">${s.status === 'ANULADA' ? 'Activar' : 'Anular'}</button>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="11" class="text-center py-6 text-slate-400">Sin ventas registradas en este mes.</td></tr>';
  }
}

function renderPosMiniKpis() {
  const todayIso = getDateParts(new Date()).isoDate;
  const active = (state.sales || []).filter(s => s.status !== 'ANULADA');
  const todayTotal = active.filter(s => s.isoDate === todayIso).reduce((a, b) => a + (Number(b.total) || 0), 0);
  const cashSales = active.filter(s => (s.method || 'Efectivo') === 'Efectivo').reduce((a, b) => a + (Number(b.total) || 0), 0);
  const movIn = (state.movements || []).filter(m => m.type === 'IN').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const movOut = (state.movements || []).filter(m => m.type === 'OUT').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const opening = Number(state.shift?.openingCash ?? state.config?.openingCash ?? 6000);
  const expected = opening + cashSales + movIn - movOut;
  const mt = document.getElementById('pos-mini-today'); if (mt) mt.textContent = clp(todayTotal);
  const me = document.getElementById('pos-mini-expected'); if (me) me.textContent = clp(expected);
}

function renderPage() {
  renderPosFamilies();
  renderPosProducts();
  renderCart();
  renderPosMiniKpis();
  renderProductsManagement();
  renderHistoryPage();
}

function handleSearchKeydown(e) {
  if (e.key === 'Enter') {
    const q = e.target.value.trim().toLowerCase();
    if (!q) return;
    const match = (state.products || []).find(p =>
      String(p.barcode || '').toLowerCase() === q ||
      String(p.name || '').toLowerCase().includes(q) ||
      String(p.key || '').toLowerCase() === q
    );
    if (match) {
      addToCart(match.id);
      e.target.value = '';
      renderPosProducts();
    }
  }
}

document.addEventListener('keydown', (e) => {
  if (window.PAGE_ID !== 'pos') return;
  if (!document.getElementById('hotkeys-enabled')?.checked) return;
  if (isModalOpen || (typeof Swal !== 'undefined' && Swal.isVisible())) return;
  const tag = (e.target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === '/') { e.preventDefault(); document.getElementById('prod-search')?.focus(); return; }
  if (e.key === 'Enter' && cart.length > 0) { e.preventDefault(); cobrarTicket(); return; }

  const key = e.key.toUpperCase();
  const q = (document.getElementById('prod-search')?.value || '').toLowerCase();
  const visibleList = (state.products || []).filter(p =>
    (selectedFamily === 'ALL' || p.familyId === selectedFamily) &&
    (String(p.name || '').toLowerCase().includes(q) || String(p.barcode || '').toLowerCase().includes(q))
  );
  const explicitMatch = (state.products || []).find(p => String(p.key || '').toUpperCase() === key);
  const slotIndex = HOTKEY_SLOTS.indexOf(key);
  const target = explicitMatch || (slotIndex >= 0 ? visibleList[slotIndex] : null);
  if (target) { e.preventDefault(); addToCart(target.id); }
});

/* === ESCÁNER DE CÓDIGO DE BARRA (Prioridad cámara trasera) === */
let html5QrScanner = null;
let scannerTargetMode = 'pos';
let scannerTargetInputId = null;
let barcodeMirror = false;
let barcodeRotation = 0;
let availableCameras = [];
let activeCameraId = null;

function isRearCameraLabel(label) {
  return /back|rear|environment|trasera|posterior|world|facing back|0,?\s*facing back/i.test(String(label || ''));
}
function isFrontCameraLabel(label) {
  return /front|user|face|frontal|delantera|selfie|true ?depth/i.test(String(label || ''));
}
function pickRearCamera(cams) {
  if (!Array.isArray(cams) || !cams.length) return null;
  const rear = cams.filter(c => isRearCameraLabel(c.label) && !isFrontCameraLabel(c.label));
  if (rear.length) {
    const mainCam = rear.find(c => /main|wide|0|principal/i.test(c.label || '') && !/ultra|macro|tele/i.test(c.label || ''));
    return mainCam || rear[0];
  }
  const nonFront = cams.filter(c => !isFrontCameraLabel(c.label));
  return nonFront.length ? nonFront[nonFront.length - 1] : cams[cams.length - 1];
}

function applyBarcodeVideoTransform() {
  const video = document.querySelector('#barcode-reader video');
  if (video) video.style.transform = `scaleX(${barcodeMirror ? -1 : 1}) rotate(${barcodeRotation}deg)`;
  const mBtn = document.getElementById('btn-cam-mirror');
  if (mBtn) mBtn.className = barcodeMirror
    ? 'px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold border border-sky-700'
    : 'px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold border border-slate-300';
  const rBtn = document.getElementById('btn-cam-rotate');
  if (rBtn) rBtn.textContent = `↻ ${barcodeRotation}°`;
}
function toggleBarcodeMirror() { barcodeMirror = !barcodeMirror; applyBarcodeVideoTransform(); }
function rotateBarcodeVideo() { barcodeRotation = (barcodeRotation + 90) % 360; applyBarcodeVideoTransform(); }

async function startScannerWithCamera(camIdOrConfig) {
  const status = document.getElementById('barcode-status');
  if (html5QrScanner) {
    try { await html5QrScanner.stop(); } catch (_) {}
    try { html5QrScanner.clear(); } catch (_) {}
  }
  html5QrScanner = new Html5Qrcode('barcode-reader');
  const config = {
    fps: 14,
    qrbox: (vw, vh) => ({ width: Math.min(320, Math.max(220, Math.floor(vw * 0.82))), height: Math.min(150, Math.max(95, Math.floor(vh * 0.42))) }),
    aspectRatio: 1.777778,
    experimentalFeatures: { useBarCodeDetectorIfSupported: true }
  };
  const isStringId = typeof camIdOrConfig === 'string' && camIdOrConfig.length > 0;
  try {
    await html5QrScanner.start(isStringId ? camIdOrConfig : { facingMode: { exact: 'environment' } }, config, onBarcodeScanned, () => {});
  } catch (_) {
    await html5QrScanner.start({ facingMode: 'environment' }, config, onBarcodeScanned, () => {});
  }
  const camObj = availableCameras.find(c => c.id === camIdOrConfig);
  barcodeMirror = camObj ? isFrontCameraLabel(camObj.label) : false;
  setTimeout(applyBarcodeVideoTransform, 250);
  if (status) status.textContent = 'Cámara trasera activa · apunta al código de barra';
}

async function switchBarcodeCamera(camId) {
  if (!camId) return;
  activeCameraId = camId;
  try { await startScannerWithCamera(camId); } catch (err) {
    const s = document.getElementById('barcode-status');
    if (s) s.textContent = 'Error cambiando cámara: ' + (err?.message || err);
  }
}

async function openBarcodeScanner(mode = 'pos', inputId = null) {
  scannerTargetMode = mode;
  scannerTargetInputId = inputId;
  const modal = document.getElementById('barcode-modal');
  const status = document.getElementById('barcode-status');
  const sel = document.getElementById('barcode-camera-select');
  if (modal) modal.classList.remove('hidden');
  if (status) status.textContent = 'Abriendo cámara trasera...';
  if (typeof Html5Qrcode === 'undefined') {
    if (status) status.textContent = 'No se pudo cargar la librería de escaneo.';
    return;
  }
  try {
    try { availableCameras = await Html5Qrcode.getCameras(); } catch (_) { availableCameras = []; }
    if (sel && availableCameras.length) {
      sel.innerHTML = availableCameras.map((c, i) => {
        const tag = isRearCameraLabel(c.label) ? ' (Trasera)' : (isFrontCameraLabel(c.label) ? ' (Frontal)' : '');
        return `<option value="${c.id}">${(c.label || 'Cámara ' + (i + 1)) + tag}</option>`;
      }).join('');
      const preferred = pickRearCamera(availableCameras) || availableCameras[availableCameras.length - 1];
      const stillRear = activeCameraId && availableCameras.some(c => c.id === activeCameraId && !isFrontCameraLabel(c.label));
      activeCameraId = stillRear ? activeCameraId : preferred.id;
      sel.value = activeCameraId;
      await startScannerWithCamera(activeCameraId);
    } else {
      await startScannerWithCamera({ facingMode: 'environment' });
    }
  } catch (err) {
    if (status) status.textContent = 'Error de cámara: ' + (err?.message || err);
  }
}

async function closeBarcodeScanner() {
  const modal = document.getElementById('barcode-modal');
  if (modal) modal.classList.add('hidden');
  if (html5QrScanner) {
    try { await html5QrScanner.stop(); } catch (_) {}
    try { html5QrScanner.clear(); } catch (_) {}
    html5QrScanner = null;
  }
}

async function onBarcodeScanned(decodedText) {
  const code = String(decodedText || '').trim();
  if (!code) return;
  await closeBarcodeScanner();
  if (scannerTargetMode === 'input' && scannerTargetInputId) {
    const inp = document.getElementById(scannerTargetInputId);
    if (inp) { inp.value = code; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.focus(); }
    return;
  }
  const match = (state.products || []).find(p => p.barcode && String(p.barcode).trim() === code);
  if (match) {
    addToCart(match.id);
    await openSwal({ icon: 'success', title: 'Agregado al ticket', text: `${match.name} (${code})`, timer: 1100, showConfirmButton: false });
  } else {
    const res = await openSwal({
      icon: 'question',
      title: 'Código no registrado',
      text: `No se encontró un producto con código ${code}. ¿Deseas crearlo ahora?`,
      showCancelButton: true,
      confirmButtonText: 'Crear producto',
      cancelButtonText: 'Cerrar'
    });
    if (res.isConfirmed) {
      await openAddProductModal(code);
    }
  }
}

function toggleMobileTicket() {
  const el = document.getElementById('mobile-ticket-card');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* === INICIALIZACIÓN === */
function initAppPage() {
  if (!requireAuth()) return;
  loadLocal();
  renderPage();
  updateSyncStatus(navigator.onLine ? 'Conectando...' : 'Sin internet');
  pullState(false);
  window.addEventListener('online', () => { if (isDirty) pushState(false); else pullState(false); });
  window.addEventListener('offline', () => updateSyncStatus('Sin internet'));
  setInterval(() => { if (isDirty && navigator.onLine) pushState(false); else pullState(false); }, 15000);
}
