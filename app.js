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
  } catch (_) {}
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

async function pushState(showToast = false) {
  state.sales = normalizeSalesArray(state.sales);
  saveLocal(true);
  if (!navigator.onLine) {
    updateSyncStatus('Sin internet · local');
    if (showToast) await openSwal({ icon: 'info', title: 'Sin conexión', text: 'Guardado localmente.' });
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
    window.OROPEL_SALES = state.sales;
    window.OROPEL_SALES_SOURCE = 'Firebase (oropel_pos/sales)';
    window.dispatchEvent(new Event('oropel:ventas-actualizadas'));
    isDirty = false;
    lastSyncedAt = new Date().toLocaleTimeString('es-CL');
    saveLocal(false);
    updateSyncStatus('Firebase OK · ' + lastSyncedAt);
    if (showToast) await openSwal({ icon: 'success', title: 'Guardado en Firebase', timer: 1000, showConfirmButton: false });
  } catch (err) {
    updateSyncStatus('Local (pendiente)');
    if (showToast) await openSwal({ icon: 'warning', title: 'Guardado local', text: err.message });
  } finally {
    clearTimeout(timer);
    isSyncing = false;
  }
}

async function pullState(showToast = false) {
  if (isModalOpen || isSyncing || !navigator.onLine) return;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(endpoint(), { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data && typeof data === 'object') {
      const remoteSales = normalizeSalesArray(data.sales);
      state = {
        ...deepClone(EMPTY_STATE),
        ...data,
        config: { ...EMPTY_STATE.config, ...(data.config || {}) },
        shift: { ...EMPTY_STATE.shift, ...(data.shift || {}) },
        users: ensureUsers(isDirty ? mergeById(state.users, data.users) : data.users),
        families: Array.isArray(data.families) ? data.families : state.families,
        products: Array.isArray(data.products) ? data.products : state.products,
        movements: Array.isArray(data.movements) ? data.movements : state.movements,
        sales: isDirty ? normalizeSalesArray(mergeById(state.sales, remoteSales)) : remoteSales
      };
      window.OROPEL_SALES = state.sales;
      window.OROPEL_SALES_SOURCE = 'Firebase (oropel_pos/sales)';
      window.dispatchEvent(new Event('oropel:ventas-actualizadas'));
      saveLocal(isDirty);
      updateSyncStatus('Firebase en línea · ' + new Date().toLocaleTimeString('es-CL'));
      if (showToast) await openSwal({ icon: 'success', title: 'Datos actualizados', timer: 1000, showConfirmButton: false });
    }
  } catch (_) {
    updateSyncStatus('Respaldo local activo');
  } finally {
    clearTimeout(timer);
  }
}
