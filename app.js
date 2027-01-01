import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getDatabase, ref, set } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { localGet, localSet, normText, getProdName, getProdCode, getProdCost, getProdPrice, createId, exportSalesCsvExcel } from "./store.js";
import { postSheetSafe, syncProductsFromSheetUpsert, attachFirebaseListeners, flushPendingSalesQueue } from "./sync.js";
import { isWeightProduct, canAddToCart, recordStockMovement, applyPurchaseOrAdjustment, archiveOrDeleteProduct } from "./inventory.js";
import { computeFinanceMetrics, renderTopProductsTable } from "./finance.js";
import { getActiveCashSession, computeExpectedCash } from "./cash.js";

const SHEETS_API_URL = "https://script.google.com/macros/s/AKfycbz8oN5foAd_h_RR6DrSSHbJfZXFn911myzIUXGkStLiJVEOHVkEvLAlQdeuNLGvcyDR/exec";
const firebaseConfig = {
  apiKey: "AIzaSyDIiFreyO7w72cMWK7wZpzZLED4oTYp-Sg",
  authDomain: "ventas-1e437.firebaseapp.com",
  databaseURL: "https://ventas-1e437-default-rtdb.firebaseio.com/",
  projectId: "ventas-1e437",
  storageBucket: "ventas-1e437.firebasestorage.app",
  messagingSenderId: "915520937915",
  appId: "1:915520937915:web:707ab851028bf6f7e5ee9e"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const FAMILIES = ["Carnes", "Alimentos", "Bebidas", "Aseo", "Golosinas", "Otros"];
const KBD_5X4 = ["1","2","3","4","5","Q","W","E","R","T","A","S","D","F","G","Z","X","C","V","B"];
const PAGE_SIZE = 20;

const state = {
  products: [], salesCache: [], cashSessions: [], purchases: [],
  creditPayments: [], auditLogs: [], stockMovements: [],
  cart: [], selectedFamily: null, prodPage: 0, pendingWeightProduct: null,
  purchaseTargetId: null, cloudReady: false, syncing: false, scanMode: "cart", scanLocked: false,
  dateFilter: { from: "", to: "", month: "", autoMonth: true }
};

let authReady = false, confirmingSale = false, html5Qr = null;
let chartCat = null, chartPay = null, chartByDay = null, chartByHour = null;

const $ = id => document.getElementById(id);
const money = v => "$" + Math.round(Number(v || 0)).toLocaleString("es-CL");
const escapeHTML = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c]));
const getOperator = () => ($("operatorName")?.value || "").trim() || "Operador";
const hasRealBarcode = p => { const c = getProdCode(p); return Boolean(c) && !c.startsWith("MAN-") && !c.startsWith("VR-"); };

function toLocalDateKey(v) {
  const dt = new Date(v || "");
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("sv-SE");
}

function getMonthBounds(monthKey) {
  const [yStr, mStr] = String(monthKey || "").split("-");
  const y = Number(yStr), m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return { from: "", to: "" };
  const from = `${yStr}-${String(m).padStart(2, "0")}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const to = `${yStr}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { from, to };
}

function syncAutoMonthBadge() {
  const badge = $("autoMonthBadge");
  if (!badge) return;
  badge.textContent = state.dateFilter.autoMonth ? "Auto-mes ON" : "Manual";
  badge.className = `badge rounded-pill ${state.dateFilter.autoMonth ? "badge-soft-emerald" : "badge-soft-indigo"}`;
}

function applyMonthFilter(monthKey, autoMonth = true) {
  const { from, to } = getMonthBounds(monthKey);
  state.dateFilter = { from, to, month: monthKey, autoMonth };
  if ($("globalMonth")) $("globalMonth").value = monthKey;
  if ($("globalDateFrom")) $("globalDateFrom").value = from;
  if ($("globalDateTo")) $("globalDateTo").value = to;
  syncAutoMonthBadge();
  render();
}

function setGlobalRange(preset) {
  const now = new Date();
  const today = toLocalDateKey(now);
  if (preset === "month") {
    const mk = today.slice(0, 7);
    applyMonthFilter(mk, true);
    return;
  }
  state.dateFilter.autoMonth = false;
  if (preset === "today") {
    state.dateFilter.from = today;
    state.dateFilter.to = today;
    state.dateFilter.month = "";
  } else if (preset === "7d") {
    const d7 = new Date(now);
    d7.setDate(now.getDate() - 6);
    state.dateFilter.from = toLocalDateKey(d7);
    state.dateFilter.to = today;
    state.dateFilter.month = "";
  } else {
    state.dateFilter.from = "";
    state.dateFilter.to = "";
    state.dateFilter.month = "";
  }
  if ($("globalMonth")) $("globalMonth").value = state.dateFilter.month;
  if ($("globalDateFrom")) $("globalDateFrom").value = state.dateFilter.from;
  if ($("globalDateTo")) $("globalDateTo").value = state.dateFilter.to;
  syncAutoMonthBadge();
  render();
}

function inGlobalRange(dateVal) {
  const key = toLocalDateKey(dateVal);
  const { from, to } = state.dateFilter;
  if (!from && !to) return true;
  if (!key) return false;
  if (from && key < from) return false;
  if (to && key > to) return false;
  return true;
}

function watchMonthRollover() {
  const check = () => {
    const currentMonth = toLocalDateKey(new Date()).slice(0, 7);
    if (state.dateFilter.autoMonth && state.dateFilter.month !== currentMonth) {
      applyMonthFilter(currentMonth, true);
      notify(`Cambio de mes detectado: período actualizado a ${currentMonth}.`);
    }
  };
  setInterval(check, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  window.addEventListener("focus", check);
}

function setHistoryRange(range) {
  const now = new Date();
  const today = toLocalDateKey(now);
  let from = "";
  let to = today;
  if (range === "today") {
    from = today;
  } else if (range === "yesterday") {
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    from = toLocalDateKey(y);
    to = from;
  } else if (range === "7d") {
    const d7 = new Date(now);
    d7.setDate(now.getDate() - 6);
    from = toLocalDateKey(d7);
  }
  if ($("histDateFrom")) $("histDateFrom").value = from;
  if ($("histDateTo")) $("histDateTo").value = to;
  if (from && $("daySummaryDate")) $("daySummaryDate").value = from;
  renderHistory();
}

const scannerModal = new bootstrap.Modal($("scannerModal"));
const weightModal = new bootstrap.Modal($("weightModal"));
const quickSaleModal = new bootstrap.Modal($("quickSaleModal"));
const bsToast = new bootstrap.Toast($("toast"), { delay: 2800 });
const notify = msg => { $("toastMsg").textContent = msg; bsToast.show(); };

async function addAudit(action, refId, detail) {
  const entry = { id: createId(), date: new Date().toISOString(), action, refId, detail, operator: getOperator() };
  state.auditLogs.push(entry);
  await localSet("auditLogs", state.auditLogs);
  if (authReady) await set(ref(db, `auditLogs/${entry.id}`), entry);
  renderAudit();
}

function getAllFamilies() {
  const extra = state.products.filter(p => !p.ephemeral && !p.archived).map(p => p.category || "Otros").filter(c => !FAMILIES.includes(c));
  return [...FAMILIES, ...new Set(extra)].slice(0, 20);
}

function getFilteredProducts() {
  const q = normText($("search")?.value || "");
  return state.products.filter(p => !p.ephemeral && !p.archived && (q || (p.category || "Otros") === state.selectedFamily) && (!q || normText(getProdName(p)).includes(q) || normText(getProdCode(p)).includes(q)));
}

function renderFamilyTabs() {
  const bar = $("familyTabs"); if (!bar) return;
  bar.innerHTML = getAllFamilies().map((fam, i) => {
    const count = state.products.filter(p => !p.ephemeral && !p.archived && (p.category || "Otros") === fam).length;
    return `<button type="button" class="family-card-btn ${state.selectedFamily === fam ? "active" : ""}" data-fam="${escapeHTML(fam)}"><span class="kbd-key">${KBD_5X4[i] || ""}</span><div class="fw-bold small text-truncate pe-3">${escapeHTML(fam)}</div><small class="text-muted">${count} ítems</small></button>`;
  }).join("");
  bar.querySelectorAll("[data-fam]").forEach(b => b.addEventListener("click", () => { state.selectedFamily = state.selectedFamily === b.dataset.fam ? null : b.dataset.fam; state.prodPage = 0; renderProducts(); }));
}

function renderProducts() {
  renderFamilyTabs();
  $("productCount").textContent = state.products.filter(p => !p.ephemeral && !p.archived).length;
  const q = ($("search")?.value || "").trim();
  const drawer = $("familyDrawer"), wrap = $("products");
  const show = Boolean(q) || Boolean(state.selectedFamily);
  drawer.style.display = show ? "block" : "none";
  if (!show) { wrap.innerHTML = ""; return; }
  const filtered = getFilteredProducts();
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  state.prodPage = Math.min(Math.max(0, state.prodPage), pages - 1);
  const slice = filtered.slice(state.prodPage * PAGE_SIZE, (state.prodPage + 1) * PAGE_SIZE);
  $("activeFamilyTitle").textContent = q ? `Buscar: "${q}"` : state.selectedFamily;
  $("activeFamilyCount").textContent = filtered.length;
  $("prodPageInfo").textContent = `Pág ${state.prodPage + 1}/${pages}`;
  wrap.innerHTML = "";
  slice.forEach((p, i) => {
    const w = isWeightProduct(p), stock = Number(p.stock || 0);
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "product-tile"; btn.disabled = stock <= 0;
    btn.innerHTML = `<span class="kbd-key">${KBD_5X4[i] || ""}</span><div class="fw-semibold small text-truncate pe-3">${escapeHTML(getProdName(p))}</div><div class="fw-bold text-accent small mt-1">${money(getProdPrice(p))}${w ? "/kg" : ""}</div><small class="text-muted">${w ? `${stock.toFixed(2)}kg` : `${stock}u`}</small>`;
    btn.addEventListener("click", () => (w ? openWeightModal(p) : addToCart(p.id)));
    wrap.appendChild(btn);
  });
}

function addToCart(id, qty = 1) {
  const p = state.products.find(x => String(x.id) === String(id) && !x.archived);
  const chk = canAddToCart(p, state.cart, qty);
  if (!chk.ok) { notify(chk.reason); return false; }
  if (isWeightProduct(p)) { openWeightModal(p); return true; }
  const ex = state.cart.find(c => c.id === p.id && !c.isWeight);
  if (ex) ex.qty += qty; else state.cart.push({ key: p.id, id: p.id, qty });
  renderCart(); return true;
}

function openWeightModal(p) {
  state.pendingWeightProduct = p;
  $("wProductName").textContent = getProdName(p);
  $("wPricePerKg").textContent = money(getProdPrice(p));
  $("wStockKg").textContent = `${Number(p.stock || 0).toFixed(2)} kg`;
  $("wGrams").value = "500";
  $("wCalculatedTotal").textContent = money(getProdPrice(p) * 0.5);
  weightModal.show();
}
$("wGrams")?.addEventListener("input", () => { if (!state.pendingWeightProduct) return; $("wCalculatedTotal").textContent = money((Number($("wGrams").value) || 0) / 1000 * getProdPrice(state.pendingWeightProduct)); });
document.querySelectorAll(".quick-grams").forEach(b => b.addEventListener("click", () => { $("wGrams").value = b.dataset.g; $("wGrams").dispatchEvent(new Event("input")); }));
$("confirmWeightBtn")?.addEventListener("click", () => {
  const p = state.pendingWeightProduct; if (!p) return;
  const g = Math.max(0, Number($("wGrams").value) || 0), kg = g / 1000;
  if (kg <= 0) return;
  const chk = canAddToCart(p, state.cart, kg);
  if (!chk.ok) return notify(chk.reason);
  state.cart.push({ key: createId(), id: p.id, qty: kg, grams: g, isWeight: true, customPrice: getProdPrice(p) });
  weightModal.hide(); renderCart();
});

const getCartTotal = () => state.cart.reduce((s, c) => { const p = state.products.find(x => x.id === c.id); return !p ? s : s + Math.round((c.customPrice ?? getProdPrice(p)) * Number(c.qty || 0)); }, 0);
function updateCashChange() { const t = getCartTotal(), g = Number($("cashGiven").value) || 0; $("cashChangeOut").textContent = !g ? "$0" : (g >= t ? money(g - t) : `Faltan ${money(t - g)}`); }

function renderCart() {
  const wrap = $("cartItems");
  if (!state.cart.length) { wrap.innerHTML = `<p class="text-muted text-center py-3 mb-0 small">Sin ítems.</p>`; $("cartTotal").textContent = "$0"; $("cartNet").textContent = "$0"; $("cartIva").textContent = "$0"; $("receiptCount").textContent = "0 ítems"; updateCashChange(); return; }
  wrap.innerHTML = ""; let total = 0;
  state.cart.forEach(c => {
    const p = state.products.find(x => x.id === c.id); if (!p) return;
    const line = Math.round((c.customPrice ?? getProdPrice(p)) * Number(c.qty || 0)); total += line;
    const row = document.createElement("div");
    row.className = "d-flex justify-content-between align-items-center py-1 border-bottom small";
    row.innerHTML = `<span class="text-truncate"><strong>${escapeHTML(getProdName(p))}</strong> ${c.isWeight ? `${c.grams}g` : `×${c.qty}`} · ${money(line)}</span><button type="button" class="btn btn-xs btn-outline-danger"><i class="bi bi-trash"></i></button>`;
    row.querySelector("button").addEventListener("click", () => { state.cart = state.cart.filter(x => x.key !== c.key); renderCart(); });
    wrap.appendChild(row);
  });
  const iva = Math.round(total * 19 / 119);
  $("cartTotal").textContent = money(total); $("cartNet").textContent = money(total - iva); $("cartIva").textContent = money(iva);
  $("receiptCount").textContent = `${state.cart.length} ítems`;
  $("mobileBarItems").textContent = `${state.cart.length} ítems`; $("mobileBarTotal").textContent = money(total);
  updateCashChange();
}

async function confirmSale() {
  if (confirmingSale || !state.cart.length) return;
  const payment = $("payment").value;
  const customer = ($("saleCustomer").value || "").trim();
  if (payment === "Por cobrar" && !customer) return notify("Ingresa nombre del cliente para fiado.");

  for (const c of state.cart) {
    const p = state.products.find(x => x.id === c.id);
    if (!p?.ephemeral && Number(p?.stock || 0) < Number(c.qty || 0)) return notify(`Stock insuficiente en ${getProdName(p)}.`);
  }

  confirmingSale = true; $("sellButton").disabled = true;
  try {
    const items = state.cart.map(c => {
      const p = state.products.find(x => x.id === c.id);
      const price = c.customPrice ?? getProdPrice(p);
      return { id: p.id, name: getProdName(p), qty: Number(c.qty), grams: c.grams || 0, price, costNet: getProdCost(p), category: p.category || "Otros", ephemeral: Boolean(c.ephemeral || p.ephemeral) };
    });
    const sale = { id: createId(), date: new Date().toISOString(), payment, customer, items, total: items.reduce((a, i) => a + Math.round(i.price * i.qty), 0), synced: false, syncStatus: "pending", syncError: "", operator: getOperator() };

    for (const i of items) {
      if (i.ephemeral) continue;
      const p = state.products.find(x => x.id === i.id);
      if (p) {
        p.stock = Math.max(0, Number(p.stock || 0) - Number(i.qty || 0));
        await recordStockMovement(db, SHEETS_API_URL, state, authReady, { productId: p.id, productName: getProdName(p), type: "out", delta: -Number(i.qty), balanceAfter: p.stock, reason: `Venta ${sale.id.slice(0, 8)}`, operator: getOperator() });
      }
    }

    state.salesCache.push(sale);
    state.cart = []; $("cashGiven").value = ""; $("saleCustomer").value = "";
    await localSet("sales", state.salesCache);
    await localSet("products", state.products.filter(p => !p.ephemeral));
    render();
    notify("Venta registrada (pendiente de sync).");
    await flushPendingSalesQueue(db, SHEETS_API_URL, state, authReady, render);
  } finally { confirmingSale = false; $("sellButton").disabled = false; }
}

/* Compras */
function refreshPurchaseDatalist() {
  const dl = $("purchaseProductList"); if (!dl) return;
  dl.innerHTML = state.products.filter(p => !p.ephemeral && !p.archived).slice(0, 400).map(p => `<option value="${escapeHTML(getProdName(p))}">${escapeHTML(getProdCode(p))} · Stock ${Number(p.stock || 0)}</option>`).join("");
}
function fillPurchaseForm(p) {
  state.purchaseTargetId = getProdCode(p);
  $("purchaseModeBadge").className = "badge text-bg-success"; $("purchaseModeBadge").textContent = "Existe";
  $("purBarcode").value = getProdCode(p); $("purName").value = getProdName(p);
  $("purCategory").value = FAMILIES.includes(p.category) ? p.category : "Otros";
  $("purCurrentStock").value = Number(p.stock || 0); $("purStockMode").value = "add"; $("purQty").value = "1";
  $("purCostNet").value = getProdCost(p); $("purPrice").value = getProdPrice(p);
  $("purchaseMatches").innerHTML = ""; updatePurchaseTotal();
}
function updatePurchaseTotal() {
  const mode = $("purStockMode").value, qty = Math.max(0, Number($("purQty").value) || 0), cost = Math.max(0, Number($("purCostNet").value) || 0);
  const prev = state.products.find(p => String(p.id) === String(state.purchaseTargetId));
  const bought = mode === "set" ? Math.max(0, (Number($("purCurrentStock").value) || 0) - Number(prev?.stock || 0)) : qty;
  $("purTotalCost").textContent = money(bought * cost);
}
function lookupPurchaseProduct(raw, fromName = false) {
  const q = normText(raw);
  if (!q) { state.purchaseTargetId = null; $("purchaseMatches").innerHTML = ""; $("purchaseModeBadge").textContent = "Esperando"; return; }
  const real = state.products.filter(p => !p.ephemeral && !p.archived);
  const exact = real.find(p => normText(getProdCode(p)) === q || normText(getProdName(p)) === q);
  if (exact) return fillPurchaseForm(exact);
  const tokens = q.split(/\s+/);
  const matches = real.filter(p => tokens.every(t => `${normText(getProdCode(p))} ${normText(getProdName(p))}`.includes(t))).slice(0, 8);
  $("purchaseMatches").innerHTML = matches.map(p => `<button type="button" class="btn btn-xs btn-outline-dark" data-pick="${escapeHTML(p.id)}">${escapeHTML(getProdName(p))} (${Number(p.stock || 0)})</button>`).join("");
  $("purchaseMatches").querySelectorAll("[data-pick]").forEach(b => b.addEventListener("click", () => { const f = real.find(x => String(x.id) === b.dataset.pick); if (f) fillPurchaseForm(f); }));
  state.purchaseTargetId = null;
  $("purchaseModeBadge").className = "badge text-bg-warning text-dark";
  $("purchaseModeBadge").textContent = matches.length ? `${matches.length} coincidencias` : "Nuevo";
  if (!fromName && !$("purName").value.trim() && !/^\d{5,}$/.test(raw)) $("purName").value = raw;
  updatePurchaseTotal();
}
$("purBarcode")?.addEventListener("input", () => lookupPurchaseProduct($("purBarcode").value, false));
$("purName")?.addEventListener("input", () => { if (!state.purchaseTargetId) lookupPurchaseProduct($("purName").value, true); });
["purStockMode", "purCurrentStock", "purQty", "purCostNet"].forEach(id => $(id)?.addEventListener("input", updatePurchaseTotal));
$("purClearBtn")?.addEventListener("click", () => { state.purchaseTargetId = null; $("purchaseForm").reset(); $("purBarcode").value = ""; $("purchaseMatches").innerHTML = ""; $("purchaseModeBadge").textContent = "Esperando"; updatePurchaseTotal(); });
$("purchaseForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const raw = $("purBarcode").value.trim(), name = $("purName").value.trim();
  const match = state.products.find(p => !p.ephemeral && (String(p.id) === String(state.purchaseTargetId) || normText(getProdName(p)) === normText(name)));
  const id = match ? match.id : (/^\d{4,}$/.test(raw) ? raw : "MAN-" + Date.now());
  const { product } = await applyPurchaseOrAdjustment(db, SHEETS_API_URL, state, authReady, {
    id, name, category: $("purCategory").value, mode: $("purStockMode").value,
    editedStock: Number($("purCurrentStock").value) || 0, qtyBought: Number($("purQty").value) || 0,
    costNet: Number($("purCostNet").value) || 0, price: Number($("purPrice").value) || 0,
    supplier: $("purSupplier").value.trim(), payment: $("purPayment").value, operator: getOperator()
  });
  await addAudit("PURCHASE", id, `${name} · Stock final: ${product.stock}`);
  $("purClearBtn").click(); render(); notify(`Actualizado: ${name} (${product.stock})`);
});

/* Inventario, Kardex, Fiados, Auditoría, Caja, Finanzas */
function renderCatalog() {
  const wrap = $("catalogTableWrap");
  if (!wrap) return;
  const q = normText($("catalogSearch")?.value || "");
  const onlyMissing = Boolean($("onlyMissingBarcode")?.checked);
  const onlyOut = Boolean($("onlyOutOfStock")?.checked);
  const list = state.products
    .filter(p => !p.ephemeral && !p.archived)
    .filter(p => {
      if (onlyMissing && hasRealBarcode(p)) return false;
      if (onlyOut && Number(p.stock || 0) > 0) return false;
      if (!q) return true;
      return (
        normText(getProdName(p)).includes(q) ||
        normText(getProdCode(p)).includes(q) ||
        normText(p.category || "Otros").includes(q)
      );
    })
    .slice(0, 120);

  if (!list.length) {
    wrap.innerHTML = `<p class="text-muted small mb-0">Sin coincidencias.</p>`;
    return;
  }

  wrap.innerHTML = `<table class="table table-hover align-middle mb-0 small"><thead><tr><th>Código</th><th>Producto</th><th>Familia</th><th class="text-end">Stock</th><th class="text-end">CPP</th><th class="text-end">Venta</th><th class="text-end">Acciones</th></tr></thead><tbody>${list.map(p => `<tr><td><code>${escapeHTML(p.id)}</code></td><td class="fw-semibold">${escapeHTML(getProdName(p))}</td><td>${escapeHTML(p.category || "Otros")}</td><td class="text-end">${Number(p.stock || 0)}</td><td class="text-end">${money(getProdCost(p))}</td><td class="text-end fw-bold text-accent">${money(getProdPrice(p))}</td><td class="text-end"><button class="btn btn-xs btn-outline-dark" data-ed="${escapeHTML(p.id)}"><i class="bi bi-pencil"></i></button> <button class="btn btn-xs btn-outline-danger" data-del="${escapeHTML(p.id)}"><i class="bi bi-trash"></i></button></td></tr>`).join("")}</tbody></table>`;
  wrap.querySelectorAll("[data-ed]").forEach(b => b.addEventListener("click", () => { const p = state.products.find(x => String(x.id) === b.dataset.ed); if (!p) return; $("pId").value = p.id; $("pName").value = getProdName(p); $("pCategory").value = p.category || "Otros"; $("pStock").value = p.stock || 0; $("pCostNet").value = getProdCost(p); $("pPrice").value = getProdPrice(p); }));
  wrap.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
    if (!confirm("¿Eliminar/archivar producto?")) return;
    const res = await archiveOrDeleteProduct(db, SHEETS_API_URL, state, authReady, b.dataset.del, getOperator());
    render(); notify(res === "archived" ? "Archivado (tiene historial)." : "Eliminado.");
  }));
}

$("productForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("pId").value.trim() || ("MAN-" + Date.now());
  const prev = state.products.find(p => String(p.id) === id);
  const nextStock = Number($("pStock").value) || 0;
  const prod = { ...(prev || {}), id, name: $("pName").value.trim(), category: $("pCategory").value, stock: nextStock, costNet: Number($("pCostNet").value) || 0, price: Number($("pPrice").value) || 0 };
  const idx = state.products.findIndex(p => String(p.id) === id);
  if (idx >= 0) state.products[idx] = prod; else state.products.push(prod);
  await localSet("products", state.products.filter(p => !p.ephemeral));
  if (authReady) await set(ref(db, `products/${id}`), prod);
  await postSheetSafe(SHEETS_API_URL, { action: "upsertProduct", product: prod });
  await recordStockMovement(db, SHEETS_API_URL, state, authReady, { productId: id, productName: prod.name, type: "adjust", delta: nextStock - Number(prev?.stock || 0), balanceAfter: nextStock, reason: "Edición catálogo", operator: getOperator() });
  e.target.reset(); render(); notify("Producto guardado.");
});

function renderCredits() {
  const map = new Map();
  const sales = state.salesCache.filter(x => x.payment === "Por cobrar" && x.customer && inGlobalRange(x.date));
  const payments = state.creditPayments.filter(p => inGlobalRange(p.date));
  for (const s of sales) {
    const cur = map.get(s.customer) || { customer: s.customer, sales: 0, paid: 0 };
    cur.sales += Number(s.total || 0); map.set(s.customer, cur);
  }
  for (const p of payments) {
    const cur = map.get(p.customer) || { customer: p.customer, sales: 0, paid: 0 };
    cur.paid += Number(p.amount || 0); map.set(s.customer, cur);
  }
  const rows = [...map.values()].map(r => ({ ...r, balance: Math.max(0, r.sales - r.paid) }));
  $("creditsSummaryBody").innerHTML = rows.length
    ? rows.map(r => `<tr><td class="fw-semibold">${escapeHTML(r.customer)}</td><td class="text-end fw-bold text-danger">${money(r.balance)}</td><td class="text-end">${money(r.sales)}</td><td class="text-end text-success">${money(r.paid)}</td></tr>`).join("")
    : `<tr><td colspan="4" class="text-center text-muted py-3">Sin fiados en el período.</td></tr>`;
  const opts = rows.filter(r => r.balance > 0).map(r => `<option value="${escapeHTML(r.customer)}">${escapeHTML(r.customer)} (${money(r.balance)})</option>`).join("");
  $("creditCustomerSelect").innerHTML = opts || `<option value="">Sin deudas</option>`;
  $("creditCustomersList").innerHTML = rows.map(r => `<option value="${escapeHTML(r.customer)}"></option>`).join("");
  $("creditPaymentsBody").innerHTML = [...payments].reverse().map(p => `<tr><td>${new Date(p.date).toLocaleString("es-CL")}</td><td>${escapeHTML(p.customer)}</td><td>${escapeHTML(p.method)}</td><td class="text-end text-success">${money(p.amount)}</td><td>${escapeHTML(p.operator || "-")}</td></tr>`).join("");
}

async function registerCreditPayment(customer, amount, method) {
  if (!customer || amount <= 0) return;
  const entry = { id: createId(), date: new Date().toISOString(), customer, amount, method, operator: getOperator() };
  state.creditPayments.push(entry);
  await localSet("creditPayments", state.creditPayments);
  if (authReady) await set(ref(db, `creditPayments/${entry.id}`), entry);
  await addAudit("CREDIT_PAYMENT", customer, `Abono ${money(amount)} (${method})`);
  renderCredits();
}

$("creditPaymentForm")?.addEventListener("submit", async e => { e.preventDefault(); await registerCreditPayment($("creditCustomerSelect").value, Number($("creditPayAmount").value) || 0, $("creditPayMethod").value); e.target.reset(); });
$("settleCreditBtn")?.addEventListener("click", async () => {
  const c = $("creditCustomerSelect").value; if (!c) return;
  const sales = state.salesCache.filter(s => s.payment === "Por cobrar" && s.customer === c).reduce((a, s) => a + Number(s.total || 0), 0);
  const paid = state.creditPayments.filter(p => p.customer === c).reduce((a, p) => a + Number(p.amount || 0), 0);
  const bal = Math.max(0, sales - paid);
  if (bal > 0) { await registerCreditPayment(c, bal, $("creditPayMethod").value); notify(`Deuda de ${c} cancelada.`); }
});

function renderFinance() {
  const m = computeFinanceMetrics(state, state.dateFilter);
  $("todayTotal").textContent = money(m.todayTotal); $("todayCount").textContent = m.todaySales.length;
  $("posPendingCount").textContent = state.salesCache.filter(s => s.syncStatus !== "synced").length;
  $("finSalesGross").textContent = money(m.salesGross); $("finSalesNet").textContent = money(m.salesNet);
  $("finIvaSale").textContent = money(m.ivaDebit); $("finCogs").textContent = money(m.cogs);
  $("finPurchasesNet").textContent = money(m.purchasesNet); $("finExpenses").textContent = money(m.expenses);
  $("finF29").textContent = money(m.f29Estimate);
  $("dist60").textContent = money(m.dist60); $("dist20a").textContent = money(m.dist20a); $("dist20b").textContent = money(m.dist20b);
  renderTopProductsTable($("topProductsBody"), $("topOrderBy")?.value || "profit", state, money, escapeHTML, state.dateFilter);
  if (typeof Chart === "undefined") return;
  chartCat?.destroy(); chartPay?.destroy(); chartByDay?.destroy(); chartByHour?.destroy();
  const opts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } };
  chartCat = new Chart($("chartCategory"), { type: "doughnut", data: { labels: Object.keys(m.byCat), datasets: [{ data: Object.values(m.byCat), backgroundColor: ["#f43f5e","#10b981","#4f46e5","#f59e0b","#8b5cf6"] }] }, options: { ...opts, cutout: "62%" } });
  chartPay = new Chart($("chartPayment"), { type: "bar", data: { labels: Object.keys(m.byPay), datasets: [{ data: Object.values(m.byPay), backgroundColor: "#10b981" }] }, options: opts });
  const days = Object.entries(m.byDay).sort((a, b) => a[0].localeCompare(b[0])).slice(-7);
  chartByDay = new Chart($("chartByDay"), { type: "line", data: { labels: days.map(e => e[0]), datasets: [{ data: days.map(e => e[1]), borderColor: "#4f46e5", fill: true }] }, options: opts });
  chartByHour = new Chart($("chartByHour"), { type: "bar", data: { labels: m.byHour.map((_, h) => `${h}h`), datasets: [{ data: m.byHour, backgroundColor: "#f59e0b" }] }, options: opts });
}

function computeDailySummary(dateKey) {
  const key = dateKey || toLocalDateKey(new Date());
  const daySales = state.salesCache.filter(s => toLocalDateKey(s.date) === key);

  let salesGross = 0;
  let cogs = 0;
  const byProd = new Map();

  for (const sale of daySales) {
    salesGross += Number(sale.total || 0);
    for (const it of sale.items || []) {
      const id = String(it.id || it.name || "");
      const prod = state.products.find(p => String(p.id) === id);
      const qty = Number(it.qty || 0);
      const lineSales = Number(it.price || 0) * qty;
      const costUnit = Number(it.costNet ?? (prod ? getProdCost(prod) : 0));
      const lineCost = costUnit * qty;
      const isWeight = Boolean(it.grams) || isWeightProduct(prod);

      cogs += lineCost;

      const cur = byProd.get(id) || { id, name: it.name || (prod ? getProdName(prod) : id), qty: 0, sales: 0, cost: 0, isWeight };
      cur.qty += qty;
      cur.sales += lineSales;
      cur.cost += lineCost;
      byProd.set(id, cur);
    }
  }

  const iva = Math.round(salesGross * 19 / 119);
  const salesNet = salesGross - iva;
  const profit = salesNet - cogs;

  const products = [...byProd.values()]
    .map(p => ({ ...p, profit: (p.sales - Math.round(p.sales * 19 / 119)) - p.cost }))
    .sort((a, b) => b.sales - a.sales);

  return { key, salesCount: daySales.length, salesGross, salesNet, cogs, profit, products };
}

function renderDaySummary() {
  const input = $("daySummaryDate");
  const tbody = $("daySummaryBody");
  if (!input || !tbody) return;

  if (!input.value) {
    input.value = $("histDateFrom")?.value || state.dateFilter.from || toLocalDateKey(new Date());
  }

  const sum = computeDailySummary(input.value);
  $("daySalesGross").textContent = money(sum.salesGross);
  $("daySalesNet").textContent = money(sum.salesNet);
  $("dayCogs").textContent = money(sum.cogs);
  $("dayProfit").textContent = money(sum.profit);

  if (!sum.products.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">Sin ventas en ${escapeHTML(sum.key)}.</td></tr>`;
    return;
  }

  tbody.innerHTML = sum.products.map(p => `
    <tr>
      <td class="fw-semibold">${escapeHTML(p.name)}</td>
      <td class="text-end">${p.isWeight ? `${p.qty.toFixed(2)} kg` : p.qty}</td>
      <td class="text-end">${money(p.sales)}</td>
      <td class="text-end text-danger">${money(p.cost)}</td>
      <td class="text-end fw-bold ${p.profit < 0 ? "text-danger" : "text-success"}">${money(p.profit)}</td>
    </tr>
  `).join("");
}

function renderHistory() {
  const from = $("histDateFrom")?.value || state.dateFilter.from || "";
  const to = $("histDateTo")?.value || state.dateFilter.to || "";
  const pay = $("histPaymentFilter")?.value || "";
  const sync = $("histSyncFilter")?.value || "";

  const list = [...state.salesCache].filter(s => {
    const d = toLocalDateKey(s.date);
    if (from && (!d || d < from)) return false;
    if (to && (!d || d > to)) return false;
    if (pay && s.payment !== pay) return false;
    const st = s.syncStatus || (s.synced ? "synced" : "pending");
    if (sync && st !== sync) return false;
    return true;
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)));

  $("salesHistory").innerHTML = list.length
    ? list.map(s => {
        const st = s.syncStatus || (s.synced ? "synced" : "pending");
        const badge = st === "synced" ? "text-bg-success" : (st === "error" ? "text-bg-danger" : "text-bg-warning text-dark");
        return `<tr><td>${new Date(s.date).toLocaleString("es-CL")}</td><td>${escapeHTML((s.items || []).map(i => `${i.name} x${i.qty}`).join(", "))}</td><td>${escapeHTML(s.payment)}${s.customer ? ` (${escapeHTML(s.customer)})` : ""}</td><td class="text-end fw-bold text-accent">${money(s.total)}</td><td><span class="badge ${badge}" title="${escapeHTML(s.syncError || "")}">${st}</span></td><td>${escapeHTML(s.operator || "-")}</td><td><button class="btn btn-xs btn-outline-warning" data-adj="${escapeHTML(s.id)}">Ajustar</button></td></tr>`;
      }).join("")
    : `<tr><td colspan="7" class="text-center text-muted py-3">Sin ventas para el filtro seleccionado.</td></tr>`;

  $("salesHistory").querySelectorAll("[data-adj]").forEach(b => b.addEventListener("click", async () => {
    const reason = prompt("Motivo del ajuste/anulación (no se borra el registro):");
    if (!reason) return;
    const s = state.salesCache.find(x => x.id === b.dataset.adj); if (!s) return;
    s.adjustedReason = reason;
    await localSet("sales", state.salesCache);
    if (authReady) await set(ref(db, `sales/${s.id}`), s);
    await addAudit("SALE_ADJUST_NOTE", s.id, reason);
    renderHistory(); notify("Ajuste registrado.");
  }));
}

function renderAudit() {
  const audits = state.auditLogs.filter(a => inGlobalRange(a.date));
  const movs = state.stockMovements.filter(m => inGlobalRange(m.date));
  const purchases = state.purchases.filter(p => inGlobalRange(p.date));

  $("auditLogBody").innerHTML = [...audits].reverse().slice(0, 100).map(a => `<tr><td>${new Date(a.date).toLocaleString("es-CL")}</td><td><code>${escapeHTML(a.action)}</code></td><td>${escapeHTML(a.refId)}</td><td>${escapeHTML(a.detail)}</td><td>${escapeHTML(a.operator)}</td></tr>`).join("");
  $("stockMovementsBody").innerHTML = [...movs].reverse().slice(0, 100).map(m => `<tr><td>${new Date(m.date).toLocaleString("es-CL")}</td><td>${escapeHTML(m.productName)}</td><td>${escapeHTML(m.type)}</td><td class="text-end ${m.delta >= 0 ? "text-success" : "text-danger"}">${m.delta > 0 ? `+${m.delta}` : m.delta}</td><td class="text-end">${m.balanceAfter}</td><td>${escapeHTML(m.reason)}</td><td>${escapeHTML(m.operator)}</td></tr>`).join("");
  $("purchasesHistoryBody").innerHTML = [...purchases].reverse().map(p => `<tr><td>${new Date(p.date).toLocaleString("es-CL")}</td><td>${escapeHTML(p.name)}</td><td>${p.mode === "set" ? "=" : "+"}</td><td class="text-end">${p.qtyBought ?? p.qty}</td><td class="text-end">${p.stockAfter ?? "-"}</td><td class="text-end">${money(p.totalCostNet)}</td><td>${escapeHTML(p.supplier || "-")}</td></tr>`).join("");
  $("purchasesCountBadge").textContent = purchases.length;
}

function renderCash() {
  const active = getActiveCashSession(state);
  $("cashStatusBadge").textContent = active ? "Abierta" : "Cerrada";
  $("openCashBox").style.display = active ? "none" : "block";
  $("closeCashBox").style.display = active ? "block" : "none";
  $("cashMovementFormBox").style.display = active ? "block" : "none";
  if (active) {
    const c = computeExpectedCash(active, state.salesCache);
    $("cashOpeningVal").textContent = money(c.opening); $("cashSalesCash").textContent = money(c.cashSales);
    $("cashMovIn").textContent = money(c.movIn); $("cashMovOut").textContent = money(c.movOut); $("cashExpected").textContent = money(c.expected);
    const counted = Number($("closeCounted").value) || 0;
    $("cashDiff").textContent = money(counted - c.expected);
  }
  const closed = state.cashSessions.filter(s => s.status === "closed" && inGlobalRange(s.closedAt || s.openedAt));
  $("cashHistoryBody").innerHTML = [...closed].reverse().map(s => `<tr><td>${new Date(s.openedAt).toLocaleString("es-CL")}</td><td>${new Date(s.closedAt).toLocaleString("es-CL")}</td><td>${money(s.openingAmount)}</td><td>${money(s.expectedCash)}</td><td>${money(s.countedCash)}</td><td class="${(s.difference || 0) < 0 ? "text-danger" : "text-success"}">${money(s.difference)}</td></tr>`).join("");
}

$("openCashBtn")?.addEventListener("click", async () => {
  const s = { id: createId(), status: "open", openedAt: new Date().toISOString(), openingAmount: Number($("openAmount").value) || 0, note: $("openNote").value.trim(), movements: [], operator: getOperator() };
  state.cashSessions.push(s); await localSet("cashSessions", state.cashSessions);
  if (authReady) await set(ref(db, `cashSessions/${s.id}`), s);
  await addAudit("CASH_OPEN", s.id, `Inicial ${money(s.openingAmount)}`); renderCash();
});
$("closeCounted")?.addEventListener("input", renderCash);
$("closeCashBtn")?.addEventListener("click", async () => {
  const active = getActiveCashSession(state); if (!active) return;
  const rawCounted = $("closeCounted").value;
  if (rawCounted === "" || Number(rawCounted) < 0) return notify("Debes registrar el efectivo contado para cerrar caja.");
  const c = computeExpectedCash(active, state.salesCache);
  const counted = Number(rawCounted);
  Object.assign(active, { status: "closed", closedAt: new Date().toISOString(), expectedCash: c.expected, countedCash: counted, difference: counted - c.expected, closeNote: $("closeNote").value.trim() });
  await localSet("cashSessions", state.cashSessions);
  if (authReady) await set(ref(db, `cashSessions/${active.id}`), active);
  await addAudit("CASH_CLOSE", active.id, `Dif: ${money(active.difference)}`); $("closeCounted").value = ""; renderCash();
});
$("addCashMovBtn")?.addEventListener("click", async () => {
  const active = getActiveCashSession(state); if (!active) return;
  const amount = Number($("movAmount").value) || 0; if (amount <= 0) return;
  active.movements.push({ id: createId(), date: new Date().toISOString(), type: $("movType").value, category: $("movCategory").value, amount, note: $("movNote").value.trim(), operator: getOperator() });
  await localSet("cashSessions", state.cashSessions);
  if (authReady) await set(ref(db, `cashSessions/${active.id}`), active);
  $("movAmount").value = ""; $("movNote").value = ""; renderCash(); renderFinance();
});

/* Teclado 5x4 */
document.addEventListener("keydown", e => {
  const tag = document.activeElement?.tagName;
  const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  if (e.key === "F2") { e.preventDefault(); $("search")?.focus(); return; }
  if (e.key === "Escape") { state.selectedFamily = null; renderProducts(); return; }
  if (typing) return;
  if (e.key === "Enter") { e.preventDefault(); confirmSale(); return; }
  const slot = KBD_5X4.indexOf(e.key.toUpperCase());
  if (slot === -1 || !document.querySelector("#tab-pos")?.classList.contains("active")) return;
  e.preventDefault();
  if ($("familyDrawer").style.display === "none") { const fam = getAllFamilies()[slot]; if (fam) { state.selectedFamily = fam; state.prodPage = 0; renderProducts(); } }
  else { const p = getFilteredProducts()[state.prodPage * PAGE_SIZE + slot]; if (p) addToCart(p.id); }
});

/* Escáner */
async function startScanner(mode) {
  state.scanMode = mode; state.scanLocked = false; scannerModal.show();
  if (html5Qr) { try { await html5Qr.stop(); } catch (_) {} }
  html5Qr = new Html5Qrcode("reader");
  try {
    await html5Qr.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 240, height: 120 } }, async code => {
      if (state.scanLocked) return; state.scanLocked = true;
      const clean = String(code).trim();
      try { await html5Qr.stop(); } catch (_) {} scannerModal.hide();
      if (mode === "purchase") { $("purBarcode").value = clean; lookupPurchaseProduct(clean, false); }
      else if (mode === "product") { $("pId").value = clean; }
      else addToCart(clean);
    });
  } catch (_) { $("scannerStatus").textContent = "Error de cámara (HTTPS)."; }
}
$("scanButton")?.addEventListener("click", () => startScanner("cart"));
$("receiptScanBtn")?.addEventListener("click", () => startScanner("cart"));
$("purScanBtn")?.addEventListener("click", () => startScanner("purchase"));
$("pScanCodeBtn")?.addEventListener("click", () => startScanner("product"));

/* Respaldo JSON & CSV */
$("exportCsvBtn")?.addEventListener("click", () => exportSalesCsvExcel(state.salesCache.filter(s => inGlobalRange(s.date))));
$("exportJsonBtn")?.addEventListener("click", () => {
  const dump = { products: state.products.filter(p => !p.ephemeral), salesCache: state.salesCache, purchases: state.purchases, cashSessions: state.cashSessions, creditPayments: state.creditPayments, auditLogs: state.auditLogs, stockMovements: state.stockMovements };
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" })); a.download = `backup-pos-${new Date().toISOString().slice(0, 10)}.json`; a.click();
});
$("importJsonInput")?.addEventListener("change", async e => {
  const file = e.target.files?.[0]; if (!file) return;
  const d = JSON.parse(await file.text());
  for (const k of ["products", "salesCache", "purchases", "cashSessions", "creditPayments", "auditLogs", "stockMovements"]) {
    if (Array.isArray(d[k])) { state[k] = d[k]; await localSet(k === "salesCache" ? "sales" : k, d[k]); }
  }
  render(); notify("Respaldo restaurado.");
});

/* Eventos generales */
function render() { refreshPurchaseDatalist(); renderProducts(); renderCatalog(); renderCart(); renderCredits(); renderHistory(); renderDaySummary(); renderAudit(); renderCash(); renderFinance(); }

$("globalMonth")?.addEventListener("change", () => {
  const mk = $("globalMonth").value;
  if (mk) applyMonthFilter(mk, mk === toLocalDateKey(new Date()).slice(0, 7));
});
$("globalDateFrom")?.addEventListener("change", () => {
  state.dateFilter.from = $("globalDateFrom").value || "";
  state.dateFilter.month = "";
  state.dateFilter.autoMonth = false;
  syncAutoMonthBadge();
  render();
});
$("globalDateTo")?.addEventListener("change", () => {
  state.dateFilter.to = $("globalDateTo").value || "";
  state.dateFilter.month = "";
  state.dateFilter.autoMonth = false;
  syncAutoMonthBadge();
  render();
});
$("globalMonthBtn")?.addEventListener("click", () => setGlobalRange("month"));
$("globalTodayBtn")?.addEventListener("click", () => setGlobalRange("today"));
$("global7dBtn")?.addEventListener("click", () => setGlobalRange("7d"));
$("globalAllBtn")?.addEventListener("click", () => setGlobalRange("all"));

$("payment").addEventListener("change", () => { $("cashChangeBox").style.display = $("payment").value === "Efectivo" ? "block" : "none"; $("saleCustomerBox").style.display = $("payment").value === "Por cobrar" ? "block" : "none"; });
$("cashGiven").addEventListener("input", updateCashChange);
document.querySelectorAll(".quick-cash").forEach(b => b.addEventListener("click", () => { $("cashGiven").value = b.dataset.cash; updateCashChange(); }));
$("sellButton").addEventListener("click", confirmSale);
$("clearButton").addEventListener("click", () => { state.cart = []; renderCart(); });
$("search").addEventListener("input", () => { state.prodPage = 0; renderProducts(); });
$("closeFamilyBtn").addEventListener("click", () => { state.selectedFamily = null; renderProducts(); });
$("prevProdPageBtn").addEventListener("click", () => { state.prodPage = Math.max(0, state.prodPage - 1); renderProducts(); });
$("nextProdPageBtn").addEventListener("click", () => { state.prodPage++; renderProducts(); });
$("topOrderBy").addEventListener("change", renderFinance);
$("catalogSearch")?.addEventListener("input", renderCatalog);
$("onlyMissingBarcode")?.addEventListener("change", renderCatalog);
$("onlyOutOfStock")?.addEventListener("change", renderCatalog);
$("clearProductFormBtn")?.addEventListener("click", () => $("productForm")?.reset());
["histDateFrom", "histDateTo", "histPaymentFilter", "histSyncFilter"].forEach(id => {
  $(id)?.addEventListener("change", renderHistory);
  $(id)?.addEventListener("input", renderHistory);
});
document.querySelectorAll("#tab-history [data-range]").forEach(btn => {
  btn.addEventListener("click", () => setHistoryRange(btn.dataset.range));
});
$("clearHistoryFilterBtn")?.addEventListener("click", () => { $("histDateFrom").value = ""; $("histDateTo").value = ""; $("histPaymentFilter").value = ""; $("histSyncFilter").value = ""; renderHistory(); });
$("daySummaryDate")?.addEventListener("change", renderDaySummary);
$("printDaySummaryBtn")?.addEventListener("click", () => {
  const sum = computeDailySummary($("daySummaryDate")?.value);
  $("printTicket").innerHTML = `
    <strong>Cierre ${escapeHTML(sum.key)}</strong><br>
    Ventas: ${sum.salesCount} · Total: ${money(sum.salesGross)}<br>
    Neto: ${money(sum.salesNet)} · CMV: ${money(sum.cogs)} · Utilidad: ${money(sum.profit)}<hr>
    ${sum.products.map(p => `${escapeHTML(p.name)} (${p.isWeight ? p.qty.toFixed(2) + "kg" : p.qty}): ${money(p.sales)}`).join("<br>")}
  `;
  window.print();
});
$("retrySyncBtn")?.addEventListener("click", () => flushPendingSalesQueue(db, SHEETS_API_URL, state, authReady, render));
$("syncFromSheetBtn")?.addEventListener("click", () => syncProductsFromSheetUpsert(SHEETS_API_URL, state, db, authReady, render, notify));
$("quickPriceBtn")?.addEventListener("click", () => quickSaleModal.show());
$("quickSaleForm")?.addEventListener("submit", e => { e.preventDefault(); const id = "VR-" + Date.now(), price = Number($("quickPriceInput").value) || 0; state.products.push({ id, name: $("quickNameInput").value.trim() || "Venta rápida", category: $("quickCatInput").value, stock: 999999, price, ephemeral: true }); state.cart.push({ key: id, id, qty: 1, customPrice: price, ephemeral: true }); quickSaleModal.hide(); renderCart(); });
$("printCurrentBtn")?.addEventListener("click", () => { $("printTicket").innerHTML = state.cart.map(c => { const p = state.products.find(x => x.id === c.id); return `${escapeHTML(getProdName(p))} x${c.qty} ${money((c.customPrice ?? getProdPrice(p)) * c.qty)}`; }).join("<br>"); window.print(); });
window.addEventListener("online", () => flushPendingSalesQueue(db, SHEETS_API_URL, state, authReady, render));

for (const key of ["products", "sales", "purchases", "cashSessions", "creditPayments", "auditLogs", "stockMovements"]) {
  const val = await localGet(key);
  if (Array.isArray(val)) state[key === "sales" ? "salesCache" : key] = val;
}

// Inicia en el mes calendario actual y activa el cambio automático de mes
const initialMonth = toLocalDateKey(new Date()).slice(0, 7);
applyMonthFilter(initialMonth, true);
watchMonthRollover();

try {
  await signInAnonymously(auth);
  authReady = true;
  attachFirebaseListeners(db, state, {
    onRender: () => { render(); flushPendingSalesQueue(db, SHEETS_API_URL, state, authReady, render); },
    onSales: () => { renderHistory(); renderDaySummary(); renderCredits(); renderFinance(); renderCash(); },
    onPurchases: () => { renderAudit(); renderFinance(); },
    onCash: () => { renderCash(); renderFinance(); },
    onCredits: renderCredits,
    onAudit: renderAudit,
    onMovements: renderAudit,
    onStatus: (txt, color) => { $("connectionText").textContent = txt; $("connectionDot").style.background = color; }
  });
} catch (_) {
  $("connectionText").textContent = "Offline";
  $("connectionDot").style.background = "#f59e0b";
}
