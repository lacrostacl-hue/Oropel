/* OROPEL POS v12 — Multi-Página, Dual PC/Celular, Sesión de Vendedor, Agrupación por Fecha y Escáner con Alta */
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
  families: [{"id": "fam_alimentos", "name": "Alimentos", "icon": "🍝"}, {"id": "fam_golosinas", "name": "Golosinas", "icon": "🍪"}, {"id": "fam_aseo", "name": "Aseo", "icon": "🧴"}, {"id": "fam_bebidas", "name": "Bebidas", "icon": "🥤"}],
  products: [{"id": "p_lista_01", "name": "FIDEO MARIPOSAS 81", "familyId": "fam_alimentos", "price": 1060, "cost": 734, "stock": 2, "key": "", "barcode": "7802500002026", "source": "Boleta", "packSize": 1, "packPrice": 1060}, {"id": "p_lista_02", "name": "FIDEO CABELLO CORTO", "familyId": "fam_alimentos", "price": 1070, "cost": 741, "stock": 2, "key": "", "barcode": "7802500001029", "source": "Boleta", "packSize": 1, "packPrice": 1070}, {"id": "p_lista_03", "name": "AZUCAR GRANULADA", "familyId": "fam_alimentos", "price": 1200, "cost": 839, "stock": 3, "key": "", "barcode": "7808743601927", "source": "Boleta", "packSize": 1, "packPrice": 1200}, {"id": "p_lista_04", "name": "FIDEO MOSTACCIOLI", "familyId": "fam_alimentos", "price": 630, "cost": 441, "stock": 2, "key": "", "barcode": "0400006837691", "source": "Boleta", "packSize": 1, "packPrice": 630}, {"id": "p_lista_05", "name": "FIDEO QUIFARO", "familyId": "fam_alimentos", "price": 630, "cost": 441, "stock": 4, "key": "", "barcode": "0400006837707", "source": "Boleta", "packSize": 1, "packPrice": 630}, {"id": "p_lista_06", "name": "FIDEO ESPIRAL", "familyId": "fam_alimentos", "price": 610, "cost": 427, "stock": 2, "key": "", "barcode": "0400006837714", "source": "Boleta", "packSize": 1, "packPrice": 610}, {"id": "p_lista_07", "name": "FIDEO CORBATA", "familyId": "fam_alimentos", "price": 610, "cost": 427, "stock": 2, "key": "", "barcode": "0400006837684", "source": "Boleta", "packSize": 1, "packPrice": 610}, {"id": "p_lista_08", "name": "GALLETA CHOCOCHIPS", "familyId": "fam_golosinas", "price": 1250, "cost": 750, "stock": 4, "key": "", "barcode": "7802215505140", "source": "Boleta", "packSize": 1, "packPrice": 1250}, {"id": "p_lista_09", "name": "GALL NIK CHIR ALEGRE", "familyId": "fam_golosinas", "price": 720, "cost": 432, "stock": 3, "key": "", "barcode": "7802215504594", "source": "Boleta", "packSize": 1, "packPrice": 720}, {"id": "p_lista_10", "name": "TP SWAN 1X40MT", "familyId": "fam_aseo", "price": 1430, "cost": 1001, "stock": 2, "key": "", "barcode": "7804653341311", "source": "Boleta", "packSize": 1, "packPrice": 1430}, {"id": "p_lista_11", "name": "TOALLA PAPEL DH1X80M", "familyId": "fam_aseo", "price": 3130, "cost": 2191, "stock": 1, "key": "", "barcode": "7804670070607", "source": "Boleta", "packSize": 1, "packPrice": 3130}, {"id": "p_lista_12", "name": "PH CONFORT 20M X4", "familyId": "fam_aseo", "price": 360, "cost": 250, "stock": 12, "key": "", "barcode": "7806500505259", "source": "Boleta", "packSize": 4, "packPrice": 1430}, {"id": "p_lista_13", "name": "TE CEYLAN", "familyId": "fam_bebidas", "price": 1080, "cost": 810, "stock": 2, "key": "", "barcode": "7801875052018", "source": "Boleta", "packSize": 1, "packPrice": 1080}, {"id": "p_lista_14", "name": "BOLS BAS C/ASA 50/65", "familyId": "fam_aseo", "price": 360, "cost": 252, "stock": 4, "key": "", "barcode": "7801875001801", "source": "Boleta", "packSize": 1, "packPrice": 360}, {"id": "p_lista_15", "name": "FIDEO SPAGHETTI 5", "familyId": "fam_alimentos", "price": 610, "cost": 427, "stock": 4, "key": "", "barcode": "0400006837677", "source": "Boleta", "packSize": 1, "packPrice": 610}, {"id": "p_lista_16", "name": "FIDEO TALLARIN 77", "familyId": "fam_alimentos", "price": 610, "cost": 427, "stock": 4, "key": "", "barcode": "0400006837660", "source": "Boleta", "packSize": 1, "packPrice": 610}, {"id": "p_lista_17", "name": "SALSA TOMATE 2P 1", "familyId": "fam_alimentos", "price": 340, "cost": 238, "stock": 10, "key": "", "barcode": "0400006951014", "source": "Boleta", "packSize": 1, "packPrice": 340}, {"id": "p_lista_18", "name": "ATUN LOMITO ACEITE", "familyId": "fam_alimentos", "price": 1290, "cost": 903, "stock": 4, "key": "", "barcode": "0400060787425", "source": "Boleta", "packSize": 1, "packPrice": 1290}, {"id": "p_lista_19", "name": "ARROZ G2 LAR DELGA", "familyId": "fam_alimentos", "price": 1210, "cost": 847, "stock": 4, "key": "", "barcode": "7804608221347", "source": "Boleta", "packSize": 1, "packPrice": 1210}, {"id": "p_lista_20", "name": "LAVALOZA ULTRA CONC", "familyId": "fam_aseo", "price": 1430, "cost": 1001, "stock": 2, "key": "", "barcode": "7805000324032", "source": "Boleta", "packSize": 1, "packPrice": 1430}, {"id": "p_lista_21", "name": "CREMA ESPESA LARGA", "familyId": "fam_alimentos", "price": 1430, "cost": 1001, "stock": 12, "key": "", "barcode": "7802900105013", "source": "Boleta", "packSize": 1, "packPrice": 1430}, {"id": "p_lista_22", "name": "ALTEZA HELADO", "familyId": "fam_golosinas", "price": 2070, "cost": 1242, "stock": 2, "key": "", "barcode": "7802230082534", "source": "Boleta", "packSize": 1, "packPrice": 2070}, {"id": "p_lista_23", "name": "ALTEZA BOCADO", "familyId": "fam_golosinas", "price": 2070, "cost": 1242, "stock": 2, "key": "", "barcode": "7802230082503", "source": "Boleta", "packSize": 1, "packPrice": 2070}, {"id": "p_lista_24", "name": "CAFE CLASICO", "familyId": "fam_bebidas", "price": 1880, "cost": 1410, "stock": 3, "key": "", "barcode": "780280000413", "source": "Boleta", "packSize": 1, "packPrice": 1880}, {"id": "p_lista_25", "name": "PROTECTOR DIARIO", "familyId": "fam_aseo", "price": 3930, "cost": 2751, "stock": 2, "key": "", "barcode": "7702031531442", "source": "Boleta", "packSize": 1, "packPrice": 3930}, {"id": "p_lista_26", "name": "BEBIDA NORMAL (PACK 6)", "familyId": "fam_bebidas", "price": 1000, "cost": 580, "stock": 6, "key": "", "barcode": "7801620003325", "source": "Boleta", "packSize": 6, "packPrice": 6000}, {"id": "p_lista_27", "name": "CHEEZELS QUESO T", "familyId": "fam_golosinas", "price": 1670, "cost": 1002, "stock": 3, "key": "", "barcode": "7802000015687", "source": "Boleta", "packSize": 1, "packPrice": 1670}, {"id": "p_lista_28", "name": "CRIOLLITA 120G", "familyId": "fam_golosinas", "price": 1670, "cost": 1002, "stock": 2, "key": "", "barcode": "8445290770943", "source": "Boleta", "packSize": 1, "packPrice": 1670}, {"id": "p_lista_29", "name": "TORTILLA QUESO T", "familyId": "fam_golosinas", "price": 1670, "cost": 1002, "stock": 2, "key": "", "barcode": "7802000021589", "source": "Boleta", "packSize": 1, "packPrice": 1670}, {"id": "p_lista_30", "name": "PAPAS ONDULADAS T", "familyId": "fam_golosinas", "price": 1670, "cost": 1002, "stock": 2, "key": "", "barcode": "7802000021558", "source": "Boleta", "packSize": 1, "packPrice": 1670}, {"id": "p_lista_31", "name": "PAPAS JAMON SERRA T", "familyId": "fam_golosinas", "price": 1670, "cost": 1002, "stock": 1, "key": "", "barcode": "7802000021565", "source": "Boleta", "packSize": 1, "packPrice": 1670}, {"id": "p_lista_32", "name": "PAPAS OREGANO T", "familyId": "fam_golosinas", "price": 1670, "cost": 1002, "stock": 1, "key": "", "barcode": "7802000021572", "source": "Boleta", "packSize": 1, "packPrice": 1670}, {"id": "p_lista_33", "name": "BEBIDA NORMAL (PACK 6)", "familyId": "fam_bebidas", "price": 1000, "cost": 580, "stock": 6, "key": "", "barcode": "7801620030349", "source": "Boleta", "packSize": 6, "packPrice": 6000}, {"id": "p_lista_34", "name": "BEBIDA NORMAL (PACK 6)", "familyId": "fam_bebidas", "price": 1000, "cost": 580, "stock": 6, "key": "", "barcode": "780162000332", "source": "Boleta", "packSize": 6, "packPrice": 6000}, {"id": "p_lista_35", "name": "LAVALOZAS LIQ LIMON", "familyId": "fam_aseo", "price": 1430, "cost": 1001, "stock": 2, "key": "", "barcode": "0400063533078", "source": "Boleta", "packSize": 1, "packPrice": 1430}, {"id": "p_lista_36", "name": "KEM XTREME TROPIK", "familyId": "fam_bebidas", "price": 1490, "cost": 1117, "stock": 1, "key": "", "barcode": "7801620011581", "source": "Boleta", "packSize": 1, "packPrice": 1490}, {"id": "p_lista_37", "name": "GAS ENERG REG URB", "familyId": "fam_bebidas", "price": 1490, "cost": 1117, "stock": 1, "key": "", "barcode": "7801620007874", "source": "Boleta", "packSize": 1, "packPrice": 1490}, {"id": "p_lista_38", "name": "GAS ENERG REG ORIG", "familyId": "fam_bebidas", "price": 1490, "cost": 1117, "stock": 1, "key": "", "barcode": "7801620011222", "source": "Boleta", "packSize": 1, "packPrice": 1490}, {"id": "p_lista_39", "name": "LECHE ENTERA", "familyId": "fam_alimentos", "price": 1500, "cost": 1050, "stock": 12, "key": "", "barcode": "7802900001308", "source": "Boleta", "packSize": 1, "packPrice": 1500}, {"id": "p_lista_40", "name": "PACK.YOGH.12 UNDS.NESTLE (4X12)", "familyId": "fam_alimentos", "price": 350, "cost": 247, "stock": 12, "key": "", "barcode": "", "source": "Vale", "packSize": 12, "packPrice": 4230}, {"id": "p_lista_41", "name": "TOALLA X 3 ABOLENGO MINI (8X3)", "familyId": "fam_aseo", "price": 500, "cost": 347, "stock": 6, "key": "", "barcode": "", "source": "Vale", "packSize": 3, "packPrice": 1490}, {"id": "p_lista_42", "name": "PAPEL HIG.FLORAX ELEG D/HOJA 4", "familyId": "fam_aseo", "price": 330, "cost": 231, "stock": 4, "key": "", "barcode": "", "source": "Vale", "packSize": 4, "packPrice": 1320}, {"id": "p_lista_43", "name": "HIG.PILUCHO D.HOJ 4X25MTS.", "familyId": "fam_aseo", "price": 320, "cost": 223, "stock": 8, "key": "", "barcode": "", "source": "Vale", "packSize": 4, "packPrice": 1270}, {"id": "p_lista_44", "name": "GALL.SODA CUBO 55 GRS.SERRANO", "familyId": "fam_golosinas", "price": 370, "cost": 221, "stock": 12, "key": "", "barcode": "", "source": "Vale", "packSize": 12, "packPrice": 4440}, {"id": "p_lista_45", "name": "MARGARINA SUREÑA PAN 125 GRS (12)", "familyId": "fam_alimentos", "price": 1000, "cost": 702, "stock": 3, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1000}, {"id": "p_lista_46", "name": "MARG.DORINA ROJA 500 GRS POTE(12)", "familyId": "fam_alimentos", "price": 2530, "cost": 1773, "stock": 2, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 2530}, {"id": "p_lista_47", "name": "ESPONJA ACANALADA 25 UNDS(12)", "familyId": "fam_aseo", "price": 350, "cost": 198, "stock": 25, "key": "", "barcode": "", "source": "Vale", "packSize": 25, "packPrice": 8750}, {"id": "p_lista_48", "name": "QUESO GAUDA LAMI.KILO OSORNO (12)", "familyId": "fam_alimentos", "price": 13870, "cost": 9710, "stock": 1, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 13870}, {"id": "p_lista_49", "name": "TOALLA BIG FLORAX 100 MTS PREP(6)", "familyId": "fam_aseo", "price": 2940, "cost": 2055, "stock": 2, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 2940}, {"id": "p_lista_50", "name": "LECHE CULTIVADA LITRO SOPROLE", "familyId": "fam_alimentos", "price": 3900, "cost": 2729, "stock": 1, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 3900}, {"id": "p_lista_51", "name": "CLORO 1 LITRO 2.5% ARCADIA(12)", "familyId": "fam_aseo", "price": 1120, "cost": 787, "stock": 3, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1120}, {"id": "p_lista_52", "name": "SAL DE MESA 1 KG. DOÑA EULALIA(10)", "familyId": "fam_alimentos", "price": 480, "cost": 336, "stock": 10, "key": "", "barcode": "", "source": "Vale", "packSize": 10, "packPrice": 4800}, {"id": "p_lista_53", "name": "ESPONJA DE ACERO (DISPLAY 12)", "familyId": "fam_aseo", "price": 450, "cost": 317, "stock": 12, "key": "", "barcode": "", "source": "Vale", "packSize": 12, "packPrice": 5430}, {"id": "p_lista_54", "name": "DETERG.POLVO 400GRS.BRIGHT(30)", "familyId": "fam_aseo", "price": 1080, "cost": 758, "stock": 4, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1080}, {"id": "p_lista_55", "name": "DETERG.OMO SOFT.C/ALOE 400G (30)", "familyId": "fam_aseo", "price": 1900, "cost": 1330, "stock": 2, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1900}, {"id": "p_lista_56", "name": "DETERG.OMO 400G TAMAÑO ECON.", "familyId": "fam_aseo", "price": 1900, "cost": 1330, "stock": 2, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1900}, {"id": "p_lista_57", "name": "T. HIG. NOSOTRAS ULTRA INVISIBLE 10", "familyId": "fam_aseo", "price": 2950, "cost": 2067, "stock": 2, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 2950}, {"id": "p_lista_58", "name": "T.HIG.ALWAYS ULTRA FINA NOCTURNA", "familyId": "fam_aseo", "price": 2190, "cost": 1535, "stock": 3, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 2190}, {"id": "p_lista_59", "name": "DET. BIO EN POLVO 800G.BOLSA(18)", "familyId": "fam_aseo", "price": 2530, "cost": 1771, "stock": 2, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 2530}, {"id": "p_lista_60", "name": "JABON LUX NUEVO 80 GRS (12X12)", "familyId": "fam_aseo", "price": 750, "cost": 525, "stock": 4, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 750}, {"id": "p_lista_61", "name": "JABON POPEYE SUPER BLCO.170G.(12)", "familyId": "fam_aseo", "price": 1750, "cost": 1222, "stock": 1, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1750}, {"id": "p_lista_62", "name": "FOSF.TALISMAN X 1 PTE.X 10 CAJITAS", "familyId": "fam_aseo", "price": 80, "cost": 58, "stock": 20, "key": "", "barcode": "", "source": "Vale", "packSize": 10, "packPrice": 830}, {"id": "p_lista_63", "name": "QUIX 200 ML.LIMON (18)", "familyId": "fam_aseo", "price": 1180, "cost": 827, "stock": 3, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1180}, {"id": "p_lista_64", "name": "TOALLI.HUMED.ALOE VERA 50", "familyId": "fam_aseo", "price": 1320, "cost": 921, "stock": 2, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1320}, {"id": "p_lista_65", "name": "TOALLAS EMULINE C/TAPA PACK 2X 80", "familyId": "fam_aseo", "price": 2760, "cost": 1929, "stock": 2, "key": "", "barcode": "", "source": "Vale", "packSize": 2, "packPrice": 5510}, {"id": "p_lista_66", "name": "BEB.KEM XTREME 473 LATA BLUE(24)", "familyId": "fam_bebidas", "price": 1590, "cost": 1190, "stock": 1, "key": "", "barcode": "", "source": "Vale", "packSize": 1, "packPrice": 1590}],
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

function toLocalIsoDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseSaleDate(raw) {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === 'number') {
    const d = new Date(raw < 1e12 ? raw * 1000 : raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'object' && typeof raw.seconds === 'number') {
    return new Date(raw.seconds * 1000);
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    const isoOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoOnly) {
      const [, yyyy, mm, dd] = isoOnly;
      return new Date(Number(yyyy), Number(mm) - 1, Number(dd), 12, 0, 0);
    }
    const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) {
      const [, dd, mm, yyyy, hh = '0', min = '0', sec = '0'] = m;
      const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(sec));
      if (!Number.isNaN(d.getTime())) return d;
    }
    const iso = new Date(s);
    if (!Number.isNaN(iso.getTime())) return iso;
  }
  return null;
}

function getSaleIsoDate(sale) {
  if (!sale || typeof sale !== 'object') return 'sin-fecha';
  if (typeof sale.isoDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sale.isoDate.trim())) {
    return sale.isoDate.trim();
  }
  const dt = parseSaleDate(sale.date || sale.createdAt || sale.timestamp || sale.isoDate);
  return dt ? toLocalIsoDate(dt) : 'sin-fecha';
}

function formatDayHeading(isoDate) {
  if (!isoDate || isoDate === 'sin-fecha') return 'Sin fecha';
  const today = getDateParts(new Date()).isoDate;
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yesterday = getDateParts(y).isoDate;
  if (isoDate === today) return 'Hoy';
  if (isoDate === yesterday) return 'Ayer';
  const [yyyy, mm, dd] = isoDate.split('-');
  const dt = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  const wd = dt.toLocaleDateString('es-CL', { weekday: 'short' });
  return `${wd.charAt(0).toUpperCase() + wd.slice(1)} ${dd}/${mm}/${yyyy}`;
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
  return arr.filter(Boolean).map(s => {
    const isoDate = getSaleIsoDate(s);
    const dt = parseSaleDate(isoDate !== 'sin-fecha' ? isoDate : (s.date || s.createdAt || s.timestamp));
    const monthKey = s.monthKey || (dt ? getDateParts(dt).monthKey : '');
    return {
      ...s,
      isoDate,
      monthKey,
      cashier: s.cashier || s.vendedor || 'Sin asignar',
      method: s.method || s.metodoPago || 'Efectivo',
      status: s.status || 'ACTIVA',
      ...computeSaleAccounting(s.total ?? s.monto ?? 0, s.cost ?? 0)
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
      window.OROPEL_SALES = state.sales;
    }
  } catch (_) {}
  seedDefaultCatalogIfEmpty();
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
    window.OROPEL_SALES_SOURCE = 'Firebase (oropel_pos)';
    window.dispatchEvent(new Event('oropel:ventas-actualizadas'));
    isDirty = false;
    lastSyncedAt = new Date().toLocaleTimeString('es-CL');
    saveLocal(false);
    renderPage();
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
        sales: isDirty ? normalizeSalesArray(mergeById(state.sales, remoteSales)) : normalizeSalesArray(mergeById(state.sales.filter(s => s.updatedAt), remoteSales))
      };
      window.OROPEL_SALES = state.sales;
      window.OROPEL_SALES_SOURCE = 'Firebase (oropel_pos)';
      window.dispatchEvent(new Event('oropel:ventas-actualizadas'));
      saveLocal(isDirty);
      renderPage();
      updateSyncStatus('Firebase en línea · ' + new Date().toLocaleTimeString('es-CL'));
      if (showToast) await openSwal({ icon: 'success', title: 'Datos actualizados', timer: 1000, showConfirmButton: false });
    }
  } catch (_) {
    updateSyncStatus('Respaldo local activo');
  } finally {
    clearTimeout(timer);
  }
}

/* === VENDEDORES === */
async function openAddUserModal() {
  const r = await openSwal({
    title: 'Nuevo Vendedor',
    html: `
      <div class="space-y-2 text-left text-sm">
        <input id="u-name" class="swal2-input m-0 w-full" placeholder="Nombre del vendedor" />
        <input id="u-pin" type="password" inputmode="numeric" maxlength="6" class="swal2-input m-0 w-full" placeholder="PIN de 4 dígitos" />
        <select id="u-role" class="swal2-select m-0 w-full">
          <option value="cashier">Vendedor / Caja</option>
          <option value="admin">Administrador</option>
        </select>
      </div>
    `,
    showCancelButton: true, confirmButtonText: 'Crear vendedor'
  });
  if (!r.isConfirmed) return;
  const name = document.getElementById('u-name').value.trim();
  const pin = document.getElementById('u-pin').value.trim();
  const role = document.getElementById('u-role').value;
  if (!name || !pin) return;
  state.users = ensureUsers(state.users);
  state.users.push({ id: 'u_' + Date.now(), name, pin, role });
  saveLocal(true); renderPage(); pushState(true);
}

async function deleteUser(id) {
  state.users = ensureUsers(state.users);
  if (state.users.length <= 1) return openSwal({ icon: 'warning', title: 'Debe quedar al menos 1 usuario' });
  const r = await openSwal({ icon: 'warning', title: '¿Eliminar vendedor?', showCancelButton: true, confirmButtonText: 'Eliminar' });
  if (!r.isConfirmed) return;
  state.users = state.users.filter(u => u.id !== id);
  saveLocal(true); renderPage(); pushState(true);
}

/* === CARRITO Y COBRO === */
function updateKeypadUI() { const el = document.getElementById('keypad-buffer'); if (el) el.textContent = keypadBuffer || '—'; }
function keypadPress(val) { if (keypadBuffer.length > 7) return; keypadBuffer += val; updateKeypadUI(); }
function keypadClear() { keypadBuffer = ''; updateKeypadUI(); }
function keypadQtyStep(delta) { if (!cart.length) return; cart[cart.length - 1].qty = Math.max(1, cart[cart.length - 1].qty + delta); renderCart(); }
function keypadSetQty() {
  if (!cart.length || !keypadBuffer) return;
  const qty = parseInt(keypadBuffer, 10);
  if (qty > 0) { cart[cart.length - 1].qty = qty; keypadClear(); renderCart(); }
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
    if (btn) btn.className = (m === method) ? 'btn-gloss btn-blue py-2.5 px-2 text-xs uppercase ring-2 ring-sky-900' : 'btn-gloss btn-gray py-2.5 px-2 text-xs uppercase';
    const mBtn = document.getElementById('mob-pay-' + key);
    if (mBtn) mBtn.className = (m === method) ? 'py-1.5 rounded-lg text-xs font-bold bg-sky-600 text-white border border-sky-700' : 'py-1.5 rounded-lg text-xs font-bold bg-slate-200 text-slate-800 border border-slate-300';
  });
}

function getProductHotkey(product, index) { return product.key ? String(product.key).toUpperCase() : (HOTKEY_SLOTS[index] || ''); }

function addToCart(id) {
  const p = (state.products || []).find(x => String(x.id) === String(id));
  if (!p) return;
  const ex = cart.find(c => String(c.id) === String(id));
  if (ex) ex.qty += 1;
  else cart.push({ id: p.id, name: p.name, price: p.price, cost: p.cost, qty: 1 });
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
  const setTxt = (id, txt) => { const n = document.getElementById(id); if (n) n.textContent = txt; };
  setTxt('cart-net', clp(acc.netSales));
  setTxt('cart-iva', clp(acc.iva));
  setTxt('cart-total', clp(total));
  setTxt('lcd-total', clp(total));
  setTxt('lcd-items-count', `${itemCount} ${itemCount === 1 ? 'ítem' : 'ítems'}`);
  setTxt('mob-cobrar-btn', '✅ COBRAR ' + clp(total));
  setTxt('mob-ticket-toggle', '🧾 Ticket (' + itemCount + ')');
}

function setPayAmount(val, total) {
  const inp = document.getElementById('pay-amount');
  if (!inp) return;
  inp.value = val;
  const diff = val - total;
  const box = document.getElementById('change-preview');
  if (box) box.innerHTML = `<div class="text-xs font-bold ${diff >= 0 ? 'text-emerald-800' : 'text-rose-700'}">${diff >= 0 ? 'VUELTO' : 'FALTA'}</div><div class="text-2xl font-black">${clp(Math.abs(diff))}</div>`;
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
    const r = await openSwal({
      title: `Cobrar ${clp(total)} (Efectivo)`,
      html: `
        <div class="space-y-2 text-sm">
          <div class="text-xs text-slate-600">Vendedor: <b>${session.name}</b></div>
          <input id="pay-amount" type="number" inputmode="numeric" value="${prefill}" oninput="setPayAmount(Number(this.value)||0, ${total})" class="swal2-input m-0 w-full text-center text-lg font-bold" />
          <div id="change-preview" class="p-2 rounded bg-emerald-50 border border-emerald-400 text-center">
            <div class="text-xs text-emerald-800 font-bold">VUELTO</div>
            <div class="text-2xl font-black text-emerald-700">${clp(prefill - total)}</div>
          </div>
        </div>
      `,
      showCancelButton: true, confirmButtonText: 'Confirmar Cobro', confirmButtonColor: '#16a34a',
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
  cart = []; keypadClear();
  saveLocal(true); renderPage(); pushState(false);

  await openSwal({ icon: 'success', title: 'Cobro registrado', html: `Vendedor: <b>${sale.cashier}</b><br/>Vuelto: <b>${clp(changeAmount)}</b>`, timer: 1600, showConfirmButton: false });
  if (document.getElementById('auto-print-bt')?.checked) await printSaleTicket(sale);
}

/* === FAMILIAS / PRODUCTOS === */
async function openAddFamilyModal() {
  const r = await openSwal({ title: 'Nueva Familia', html: `<input id="fam-name" class="swal2-input" placeholder="Nombre" /><input id="fam-icon" class="swal2-input" value="📦" />`, showCancelButton: true, confirmButtonText: 'Crear' });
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
  const families = Array.isArray(state.families) && state.families.length
    ? state.families
    : [{ id: 'fam_general', name: 'General', icon: '📦' }];
  const opts = families.map(f => `<option value="${f.id}">${f.icon || ''} ${f.name}</option>`).join('');
  const safeCode = String(prefillBarcode || '').trim();

  const r = await openSwal({
    title: 'Nuevo Producto',
    html: `
      <div class="space-y-2 text-left text-sm">
        <input id="p-name" class="swal2-input m-0 w-full" placeholder="Nombre producto" />
        <select id="p-fam" class="swal2-select m-0 w-full">${opts}</select>
        <input id="p-price" type="number" class="swal2-input m-0 w-full" placeholder="Precio venta" />
        <input id="p-cost" type="number" class="swal2-input m-0 w-full" placeholder="Costo unitario" />
        <input id="p-stock" type="number" class="swal2-input m-0 w-full" value="20" />
        <input id="p-key" class="swal2-input m-0 w-full" maxlength="2" placeholder="Tecla rápida" />
        <input id="p-barcode" class="swal2-input m-0 w-full" value="${safeCode.replace(/"/g, '&quot;')}" placeholder="Código de barra" />
      </div>
    `,
    showCancelButton: true, confirmButtonText: 'Guardar',
    preConfirm: () => {
      const name = document.getElementById('p-name').value.trim();
      const price = Number(document.getElementById('p-price').value) || 0;
      if (!name) { Swal.showValidationMessage('Ingresa el nombre del producto'); return false; }
      if (price <= 0) { Swal.showValidationMessage('Ingresa un precio de venta mayor a 0'); return false; }
      return true;
    }
  });
  if (!r.isConfirmed) return;

  if (!Array.isArray(state.families) || !state.families.length) {
    state.families = families;
  }

  const name = document.getElementById('p-name').value.trim();
  const price = Number(document.getElementById('p-price').value) || 0;
  const barcode = document.getElementById('p-barcode').value.trim();
  const newProd = {
    id: 'p_' + Date.now(),
    name,
    familyId: document.getElementById('p-fam').value,
    price,
    cost: Number(document.getElementById('p-cost').value) || 0,
    stock: Number(document.getElementById('p-stock').value) || 0,
    key: document.getElementById('p-key').value.trim().toUpperCase(),
    barcode
  };
  state.products.push(newProd);
  saveLocal(true); renderPage(); pushState(true);
  return newProd;
}

async function openEditProductModal(id) {
  const p = (state.products || []).find(x => String(x.id) === String(id));
  if (!p) return;
  const opts = (state.families || []).map(f => `<option value="${f.id}" ${f.id === p.familyId ? 'selected' : ''}>${f.icon || ''} ${f.name}</option>`).join('');
  const r = await openSwal({
    title: 'Editar Producto', showDenyButton: true, denyButtonText: 'Eliminar', showCancelButton: true, confirmButtonText: 'Guardar',
    html: `
      <div class="space-y-2 text-left text-sm">
        <input id="ep-name" class="swal2-input m-0 w-full" value="${p.name}" />
        <select id="ep-fam" class="swal2-select m-0 w-full">${opts}</select>
        <input id="ep-price" type="number" class="swal2-input m-0 w-full" value="${p.price}" />
        <input id="ep-cost" type="number" class="swal2-input m-0 w-full" value="${p.cost || 0}" />
        <input id="ep-stock" type="number" class="swal2-input m-0 w-full" value="${p.stock || 0}" />
        <input id="ep-key" class="swal2-input m-0 w-full" value="${p.key || ''}" />
        <input id="ep-barcode" class="swal2-input m-0 w-full" value="${p.barcode || ''}" />
      </div>
    `
  });
  if (r.isDenied) { state.products = state.products.filter(x => String(x.id) !== String(id)); saveLocal(true); renderPage(); pushState(true); return; }
  if (!r.isConfirmed) return;
  p.name = document.getElementById('ep-name').value.trim() || p.name;
  p.familyId = document.getElementById('ep-fam').value;
  p.price = Number(document.getElementById('ep-price').value) || p.price;
  p.cost = Number(document.getElementById('ep-cost').value) || 0;
  p.stock = Math.max(0, Number(document.getElementById('ep-stock').value) || 0);
  p.key = document.getElementById('ep-key').value.trim().toUpperCase();
  p.barcode = document.getElementById('ep-barcode').value.trim();
  saveLocal(true); renderPage(); pushState(true);
}

/* === MOVIMIENTOS / CAJA / IMPRESIÓN === */
async function editOpeningCashModal() {
  const cur = Number(state.shift?.openingCash ?? state.config?.openingCash ?? 6000);
  const res = await openSwal({ title: 'Fondo Inicial de Caja', html: `<input id="open-cash-input" type="number" class="swal2-input" value="${cur}" />`, showCancelButton: true, confirmButtonText: 'Guardar' });
  if (!res.isConfirmed) return;
  const val = Number(document.getElementById('open-cash-input').value) || 0;
  state.shift.openingCash = val; state.config.openingCash = val;
  saveLocal(true); renderPage(); pushState(true);
}

async function toggleVoid(id) {
  const s = (state.sales || []).find(x => String(x.id) === String(id));
  if (!s) return;
  const nextStatus = s.status === 'ANULADA' ? 'ACTIVA' : 'ANULADA';
  const r = await openSwal({ icon: 'warning', title: `¿Cambiar Ticket #${s.id} a ${nextStatus}?`, showCancelButton: true, confirmButtonText: 'Confirmar' });
  if (!r.isConfirmed) return;
  s.status = nextStatus;
  saveLocal(true); renderPage(); pushState(false);
}

async function addMovement() {
  const type = document.getElementById('mv-type').value;
  const amount = Number(document.getElementById('mv-amount').value) || 0;
  const note = document.getElementById('mv-note').value.trim() || (type === 'IN' ? 'Ingreso' : 'Retiro');
  if (amount <= 0) return;
  state.movements.unshift({ id: 'mv_' + Date.now(), time: new Date().toLocaleTimeString('es-CL'), cashier: currentSession?.name || 'Caja', type, note, amount });
  document.getElementById('mv-amount').value = ''; document.getElementById('mv-note').value = '';
  saveLocal(true); renderPage(); pushState(false);
}

async function cerrarCajaModal() {
  const cashSales = (state.sales || []).filter(s => s.status !== 'ANULADA' && (s.method || 'Efectivo') === 'Efectivo').reduce((a, b) => a + (Number(b.total) || 0), 0);
  const movIn = (state.movements || []).filter(m => m.type === 'IN').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const movOut = (state.movements || []).filter(m => m.type === 'OUT').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const opening = Number(state.shift?.openingCash ?? state.config?.openingCash ?? 6000);
  const expected = opening + cashSales + movIn - movOut;
  const r = await openSwal({ title: 'Cerrar Caja', html: `Esperado: <b>${clp(expected)}</b><input id="close-cash" type="number" class="swal2-input" value="${expected}" />`, showCancelButton: true, confirmButtonText: 'Registrar' });
  if (!r.isConfirmed) return;
  const counted = Number(document.getElementById('close-cash').value) || 0;
  state.movements.unshift({ id: 'mv_' + Date.now(), time: new Date().toLocaleTimeString('es-CL'), cashier: currentSession?.name || 'Caja', type: 'OUT', note: `Cierre caja (contado ${clp(counted)})`, amount: counted });
  saveLocal(true); renderPage(); pushState(true);
}

async function connectBluetoothPrinter() {
  if (!navigator.bluetooth) return openSwal({ icon: 'info', title: 'Web Bluetooth no disponible' });
  try {
    const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'] });
    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();
    for (const srv of services) {
      const chars = await srv.getCharacteristics();
      const w = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
      if (w) { btCharacteristic = w; break; }
    }
    if (btCharacteristic) { const btn = document.getElementById('bt-btn'); if (btn) btn.textContent = 'BT OK'; }
  } catch (err) { await openSwal({ icon: 'error', title: 'Error Bluetooth', text: err.message }); }
}

async function printSaleTicket(sale) {
  if (!sale) return;
  const area = document.getElementById('ticket-print-area');
  if (!area) return;
  area.innerHTML = `<div style="text-align:center;font-weight:bold;">OROPEL</div><div>Ticket #${sale.id}</div><div>${sale.date}</div><div>Vendedor: ${sale.cashier}</div><hr/><div>${(sale.note || '').replace(/\|/g, '<br/>')}</div><hr/><b>TOTAL: ${clp(sale.total)}</b>`;
  area.classList.remove('hidden'); window.print(); setTimeout(() => area.classList.add('hidden'), 600);
}

function printLastSale() { if (state.sales?.length) printSaleTicket(state.sales[0]); }

function exportCSV() {
  const header = ['ID','Fecha','Vendedor','Medio','Estado','Total','Nota'];
  const rows = (state.sales || []).map(s => [s.id, s.date, s.cashier || '', s.method || 'Efectivo', s.status, s.total, s.note || '']);
  const csv = [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'ventas_oropel_v12.csv';
  a.click();
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `respaldo_oropel_${getDateParts().isoDate}.json`; a.click();
}
function triggerImportJSON() { document.getElementById('json-import-input')?.click(); }
async function importJSON(e) {
  const file = e.target.files?.[0]; if (!file) return;
  state = { ...deepClone(EMPTY_STATE), ...JSON.parse(await file.text()) };
  state.sales = normalizeSalesArray(state.sales);
  saveLocal(true); renderPage();
}

/* === RENDER POS & PRODUCTOS === */
function renderPosFamilies() {
  const el = document.getElementById('pos-family-tabs'); if (!el) return;
  const tabs = [{ id: 'ALL', name: 'Todas', icon: '📦' }, ...(state.families || [])];
  el.innerHTML = tabs.map(f => `<button onclick="selectedFamily='${f.id}';renderPosFamilies();renderPosProducts()" class="btn-gloss ${selectedFamily === f.id ? 'btn-orange ring-2 ring-amber-800' : 'btn-gray'} px-2.5 py-1.5 text-xs whitespace-nowrap shrink-0">${f.icon || ''} ${f.name}</button>`).join('');
}

function renderPosProducts() {
  const grid = document.getElementById('pos-products-grid'); if (!grid) return;
  const q = (document.getElementById('prod-search')?.value || '').toLowerCase();
  const list = (state.products || []).filter(p => (selectedFamily === 'ALL' || p.familyId === selectedFamily) && (String(p.name || '').toLowerCase().includes(q) || String(p.barcode || '').toLowerCase().includes(q)));
  grid.innerHTML = list.map((p, idx) => `<button type="button" onclick="addToCart('${p.id}')" class="btn-gloss ${COLOR_CLASSES[idx % COLOR_CLASSES.length]} p-2.5 min-h-[78px] flex flex-col justify-between text-left"><div class="flex justify-between w-full"><span class="text-xs font-black">${p.name}</span><span class="text-[10px] font-mono">${getProductHotkey(p, idx)}</span></div><div class="flex justify-between w-full font-mono mt-1.5"><span class="text-xs font-black">${clp(p.price)}</span><span class="text-[10px]">STK:${p.stock}</span></div></button>`).join('') || '<p class="col-span-full text-center text-slate-500 text-xs py-10">Sin productos.</p>';
}

function renderProductsManagement() {
  const famEl = document.getElementById('manage-families-list');
  if (famEl) famEl.innerHTML = (state.families || []).map(f => `<div class="flex justify-between bg-slate-50 border rounded-lg px-2.5 py-1.5 text-xs"><span class="font-bold">${f.icon || ''} ${f.name}</span><button onclick="deleteFamily('${f.id}')" class="text-rose-700 font-bold">Eliminar</button></div>`).join('') || '<p class="text-xs text-slate-400">Sin familias.</p>';
  const usersEl = document.getElementById('manage-users-list');
  if (usersEl) usersEl.innerHTML = ensureUsers(state.users).map(u => `<div class="flex justify-between bg-slate-50 border rounded-lg px-2.5 py-1.5 text-xs"><span class="font-bold">👤 ${u.name} (${u.role})</span><button onclick="deleteUser('${u.id}')" class="text-rose-700 font-bold">Eliminar</button></div>`).join('');
  const tbody = document.getElementById('mgmt-products-tbody');
  if (tbody) {
    const famMap = new Map((state.families || []).map(f => [f.id, f.name]));
    tbody.innerHTML = (state.products || []).map(p => `<tr class="hover:bg-slate-50"><td class="py-1.5 px-2 font-mono">${p.key || '—'}</td><td class="px-2 font-mono text-[11px]">${p.barcode || '—'}</td><td class="px-2 font-bold">${p.name}</td><td class="px-2">${famMap.get(p.familyId) || '—'}</td><td class="px-2 text-right font-mono text-emerald-700">${clp(p.price)}</td><td class="px-2 text-right font-mono">${clp(p.cost || 0)}</td><td class="px-2 text-right font-mono">${p.stock ?? 0}</td><td class="px-2 text-right"><button onclick="openEditProductModal('${p.id}')" class="px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-bold">Editar</button></td></tr>`).join('') || '<tr><td colspan="8" class="text-center py-6 text-slate-400">Sin productos.</td></tr>';
  }
}

/* === HISTORIAL AGRUPADO POR FECHA === */
function renderHistoryPage() {
  const container = document.getElementById('historial-grouped');
  if (!container) return;

  const q = (document.getElementById('hist-search')?.value || '').trim().toLowerCase();
  const dateFilter = document.getElementById('hist-date')?.value || '';
  const sellerFilter = document.getElementById('hist-seller')?.value || '';
  const statusFilter = document.getElementById('hist-status')?.value || 'ALL';

  const allSales = normalizeSalesArray(state.sales);

  const selSeller = document.getElementById('hist-seller');
  if (selSeller) {
    const prev = selSeller.value;
    const sellers = Array.from(new Set(allSales.map(s => s.cashier || 'Sin asignar'))).sort();
    selSeller.innerHTML = '<option value="">Todos los vendedores</option>' + sellers.map(s => `<option value="${s}">${s}</option>`).join('');
    if (sellers.includes(prev)) selSeller.value = prev;
  }

  const filtered = allSales.filter(s => {
    const saleIso = getSaleIsoDate(s);
    if (dateFilter && saleIso !== dateFilter) return false;
    if (sellerFilter && (s.cashier || 'Sin asignar') !== sellerFilter) return false;
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    if (q) {
      const hay = `${s.id} ${s.cashier} ${s.method} ${s.note || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const active = filtered.filter(s => s.status !== 'ANULADA');
  const totalSales = active.reduce((a, b) => a + (Number(b.total) || 0), 0);
  const totalCost = active.reduce((a, b) => a + (Number(b.cost) || 0), 0);
  const acc = computeSaleAccounting(totalSales, totalCost);

  const map = new Map();
  filtered.forEach(s => {
    const key = getSaleIsoDate(s);
    if (!map.has(key)) map.set(key, { isoDate: key, title: formatDayHeading(key), sales: [], total: 0, count: 0 });
    const g = map.get(key);
    g.sales.push(s);
    g.count += 1;
    if (s.status !== 'ANULADA') g.total += Number(s.total) || 0;
  });

  const groups = Array.from(map.values()).sort((a, b) => b.isoDate.localeCompare(a.isoDate));

  const setTxt = (id, t) => { const n = document.getElementById(id); if (n) n.textContent = t; };
  setTxt('kpi-total', clp(totalSales));
  setTxt('kpi-count', String(active.length));
  setTxt('kpi-days', String(groups.length));
  setTxt('kpi-prov', `U: ${clp(acc.net)} · L/A: ${clp(acc.utility)} · D: ${clp(acc.fuel)}`);

  if (!groups.length) {
    container.innerHTML = '<div class="bg-white border-2 border-slate-300 rounded-xl p-6 text-center text-slate-500 text-sm">No hay ventas para los filtros seleccionados.</div>';
    return;
  }

  container.innerHTML = groups.map((g, idx) => `
    <details class="bg-white border-2 border-slate-300 rounded-xl overflow-hidden mb-2.5" ${idx === 0 ? 'open' : ''}>
      <summary class="bg-slate-800 text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="font-black text-sm">${g.title}</span>
          <span class="text-[11px] px-2 py-0.5 rounded bg-slate-700 text-sky-200 font-mono">${g.count} ticket(s)</span>
        </div>
        <div class="font-mono font-black text-emerald-300 text-sm">${clp(g.total)}</div>
      </summary>
      <div class="divide-y divide-slate-200">
        ${g.sales.map(s => `
          <div class="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${s.status === 'ANULADA' ? 'opacity-50 line-through' : ''}">
            <div class="min-w-0">
              <div class="font-bold text-slate-900">#${s.id} · 👤 ${s.cashier} · <span class="text-sky-700">${s.method}</span></div>
              <div class="text-[11px] text-slate-500 truncate">${s.date} · ${s.note || ''}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="font-mono font-black text-slate-900">${clp(s.total)}</span>
              <button onclick="printSaleTicket(state.sales.find(x=>String(x.id)==='${s.id}'))" class="px-2 py-1 rounded bg-indigo-100 text-indigo-800 font-bold">Ticket</button>
              <button onclick="toggleVoid('${s.id}')" class="px-2 py-1 rounded bg-slate-200 font-bold">${s.status === 'ANULADA' ? 'Activar' : 'Anular'}</button>
            </div>
          </div>
        `).join('')}
      </div>
    </details>
  `).join('');
}

function setAllHistoryGroups(open) {
  document.querySelectorAll('#historial-grouped details').forEach(d => { d.open = open; });
}

function renderPosMiniKpis() {
  const todayIso = getDateParts(new Date()).isoDate;
  const active = (state.sales || []).filter(s => s.status !== 'ANULADA');
  const todayTotal = active.filter(s => s.isoDate === todayIso).reduce((a, b) => a + (Number(b.total) || 0), 0);
  const cashSales = active.filter(s => (s.method || 'Efectivo') === 'Efectivo').reduce((a, b) => a + (Number(b.total) || 0), 0);
  const movIn = (state.movements || []).filter(m => m.type === 'IN').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const movOut = (state.movements || []).filter(m => m.type === 'OUT').reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const expected = Number(state.shift?.openingCash ?? 6000) + cashSales + movIn - movOut;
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

function findProductByBarcode(code) {
  const clean = String(code || '').trim();
  if (!clean) return null;
  const products = state.products || [];
  let match = products.find(p => String(p.barcode || '').trim() === clean);
  if (match) return match;
  const noZeros = clean.replace(/^0+/, '');
  if (noZeros) {
    match = products.find(p => String(p.barcode || '').trim().replace(/^0+/, '') === noZeros);
  }
  return match || null;
}

async function handleSearchKeydown(e) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const q = e.target.value.trim();
  if (!q) return;

  const byCode = findProductByBarcode(q);
  if (byCode) {
    addToCart(byCode.id);
    e.target.value = '';
    renderPosProducts();
    return;
  }

  const byName = (state.products || []).find(p => String(p.name || '').toLowerCase().includes(q.toLowerCase()));
  if (byName) {
    addToCart(byName.id);
    e.target.value = '';
    renderPosProducts();
    return;
  }

  if (/^[0-9A-Za-z\-]{4,}$/.test(q)) {
    const r = await openSwal({
      icon: 'question',
      title: 'Código no encontrado',
      html: `No existe producto con <code>${q}</code>.<br/>¿Quieres crearlo ahora?`,
      showCancelButton: true,
      confirmButtonText: '➕ Crear producto',
      cancelButtonText: 'Cancelar'
    });
    if (r.isConfirmed) {
      const created = await openAddProductModal(q);
      if (created) {
        addToCart(created.id);
        e.target.value = '';
      }
    }
  }
}

/* Escáner cámara trasera + pistola */
let html5QrScanner = null;
let isHandlingScan = false;

async function handleScannedBarcode(code) {
  const clean = String(code || '').trim();
  if (!clean || isHandlingScan) return;
  isHandlingScan = true;
  try {
    await closeBarcodeScanner();
    const match = findProductByBarcode(clean);
    if (match) {
      addToCart(match.id);
      const searchInp = document.getElementById('prod-search');
      if (searchInp) searchInp.value = '';
      renderPosProducts();
      await openSwal({
        icon: 'success',
        title: match.name,
        text: `Agregado al ticket (${clp(match.price)})`,
        timer: 900,
        showConfirmButton: false
      });
      return;
    }

    const r = await openSwal({
      icon: 'question',
      title: 'Código no registrado',
      html: `No se encontró producto con <code>${clean}</code>.<br/>¿Quieres crearlo ahora?`,
      showCancelButton: true,
      confirmButtonText: '➕ Crear producto',
      cancelButtonText: 'Cerrar',
      confirmButtonColor: '#16a34a'
    });
    if (r.isConfirmed) {
      const created = await openAddProductModal(clean);
      if (created) addToCart(created.id);
    }
  } finally {
    isHandlingScan = false;
  }
}

async function openBarcodeScanner() {
  const modal = document.getElementById('barcode-modal');
  if (modal) modal.classList.remove('hidden');
  isHandlingScan = false;
  if (typeof Html5Qrcode === 'undefined') {
    await openSwal({ icon: 'error', title: 'Escáner no disponible', text: 'No cargó html5-qrcode.' });
    return;
  }
  if (html5QrScanner) await closeBarcodeScanner();
  html5QrScanner = new Html5Qrcode('barcode-reader');
  try {
    await html5QrScanner.start(
      { facingMode: 'environment' },
      { fps: 12, qrbox: { width: 250, height: 140 } },
      (decodedText) => { handleScannedBarcode(decodedText); },
      () => {}
    );
  } catch (err) {
    await closeBarcodeScanner();
    await openSwal({ icon: 'warning', title: 'Cámara no disponible', text: err?.message || 'Revisa permisos en HTTPS.' });
  }
}

async function closeBarcodeScanner() {
  const modal = document.getElementById('barcode-modal');
  if (modal) modal.classList.add('hidden');
  if (html5QrScanner) {
    try { await html5QrScanner.stop(); } catch (_) {}
    try { await html5QrScanner.clear(); } catch (_) {}
    html5QrScanner = null;
  }
}
function toggleMobileTicket() { document.getElementById('mobile-ticket-card')?.scrollIntoView({ behavior: 'smooth' }); }

function initAppPage() {
  if (!requireAuth()) return;
  loadLocal();
  renderPage();
  updateSyncStatus(navigator.onLine ? 'Conectando...' : 'Sin internet');
  pullState(false);

  window.addEventListener('oropel:ventas-actualizadas', (e) => {
    const list = e.detail?.lista;
    if (Array.isArray(list) && list.length) {
      state.sales = normalizeSalesArray(list);
      renderPage();
      updateSyncStatus(window.OROPEL_SALES_SOURCE || 'Firebase OK');
    }
  });
  window.addEventListener('online', () => { if (isDirty) pushState(false); else pullState(false); });
  setInterval(() => { if (isDirty && navigator.onLine) pushState(false); else pullState(false); }, 15000);
}


async function editSaleRecord(saleId, updates) {
  const s = (state.sales || []).find(x => String(x.id) === String(saleId));
  if (!s) return false;
  const total = Math.max(0, Number(updates.total ?? s.total) || 0);
  const cost = Math.max(0, Number(updates.cost ?? s.cost) || 0);
  const acc = computeSaleAccounting(total, cost);
  s.method = String(updates.method || s.method || 'Efectivo');
  s.cashier = String(updates.cashier || s.cashier || 'Sin asignar');
  s.vendedor = s.cashier;
  s.metodoPago = s.method;
  s.total = total;
  s.cost = cost;
  s.netSales = acc.netSales;
  s.netCost = acc.netCost;
  s.iva = acc.iva;
  s.ivaCredit = acc.ivaCredit;
  s.ivaPayable = acc.ivaPayable;
  s.profit = acc.profit;
  s.utility = acc.utility;
  s.fuel = acc.fuel;
  s.net = acc.net;
  s.updatedAt = new Date().toISOString();
  state.sales = normalizeSalesArray(state.sales);
  window.OROPEL_SALES = state.sales;
  saveLocal(true);
  renderPage();
  await pushState(true);
  return true;
}


async function setSaleStatusRecord(saleId, nextStatus) {
  if (!Array.isArray(state.sales) || !state.sales.length) {
    loadLocal();
  }
  const normalized = nextStatus === "ANULADA" ? "ANULADA" : "ACTIVA";
  let rec = (state.sales || []).find(x => String(x.id) === String(saleId));
  if (!rec && Array.isArray(window.OROPEL_SALES)) {
    const found = window.OROPEL_SALES.find(x => String(x.id) === String(saleId));
    if (found) {
      rec = { ...found, status: normalized };
      state.sales.unshift(rec);
    }
  } else if (rec) {
    rec.status = normalized;
  }
  rec.updatedAt = new Date().toISOString();
  state.sales = normalizeSalesArray(state.sales);
  window.OROPEL_SALES = state.sales;
  saveLocal(true);

  if (navigator.onLine) {
    try {
      const url = `${FIREBASE_DB_URL.replace(/\/+$/, '')}/${FIREBASE_ROOT}.json`;
      const g = await fetch(url, { cache: "no-store" });
      if (g.ok) {
        const remote = await g.json();
        if (remote && typeof remote === "object") {
          const remoteSales = Array.isArray(remote.sales) ? remote.sales : Object.values(remote.sales || {});
          const merged = mergeById(state.sales, remoteSales).map(item =>
            String(item.id) === String(saleId) ? { ...item, status: normalized, updatedAt: rec.updatedAt } : item
          );
          state.sales = normalizeSalesArray(merged).sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
          window.OROPEL_SALES = state.sales;
          await fetch(url, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...remote, ...state, sales: state.sales, updatedAt: new Date().toISOString() })
          });
          isDirty = false;
          lastSyncedAt = new Date().toLocaleTimeString("es-CL");
          saveLocal(false);
        }
      }
    } catch (_) {}
  }
  if (typeof renderPage === "function") renderPage();
  window.dispatchEvent(new CustomEvent("oropel:ventas-actualizadas", { detail: { lista: state.sales } }));
  return true;
}


function seedDefaultCatalogIfEmpty() {
  if (!Array.isArray(state.families) || !state.families.length) {
    state.families = deepClone(EMPTY_STATE.families);
  }
  if (!Array.isArray(state.products) || !state.products.length) {
    state.products = deepClone(EMPTY_STATE.products);
  }
}

async function replaceProductsWithLista66() {
  const r = await openSwal({
    icon: 'warning',
    title: '¿Reemplazar todo el catálogo?',
    html: 'Se reemplazarán las familias y productos actuales por la lista de <b>66 productos</b> (Alimentos, Golosinas, Aseo y Bebidas).',
    showCancelButton: true,
    confirmButtonText: 'Sí, reemplazar',
    confirmButtonColor: '#16a34a'
  });
  if (!r.isConfirmed) return;
  state.families = deepClone(EMPTY_STATE.families);
  state.products = deepClone(EMPTY_STATE.products);
  selectedFamily = 'ALL';
  saveLocal(true);
  renderPage();
  await pushState(true);
}
