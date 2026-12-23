import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getDatabase, ref, get, onValue, runTransaction, set, remove } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";

/* =========================================
   1. CONFIGURACIÓN
========================================= */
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

const DB_NAME = "caja-pos-local";
const STORE_NAME = "data";

let products = [];
let salesCache = [];
let cart = [];
let cloudReady = false;
let authReady = false;
let syncing = false;
let confirmingSale = false;
let html5Qr = null;
let chartCat = null;
let chartPay = null;

const $ = id => document.getElementById(id);
const money = v => "$" + Math.round(Number(v || 0)).toLocaleString("es-CL");
const escapeHTML = v => String(v ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
}[c]));
const createId = () => (crypto.randomUUID ? crypto.randomUUID() : "sale-" + Date.now() + "-" + Math.random().toString(36).slice(2));

/* =========================================
   2. INDEXEDDB LOCAL
========================================= */
const localDBPromise = new Promise((resolve, reject) => {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME);
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function localGet(key) {
  const dbLocal = await localDBPromise;
  return new Promise((resolve, reject) => {
    const req = dbLocal.transaction(STORE_NAME).objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function localSet(key, value) {
  const dbLocal = await localDBPromise;
  return new Promise((resolve, reject) => {
    const tx = dbLocal.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

let toastTimer;
function notify(msg) {
  const t = $("toast");
  if (!t) return;
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.style.display = "none"; }, 3800);
}

/* =========================================
   3. SINCRONIZACIÓN CON GOOGLE SHEETS
========================================= */
async function syncProductsFromSheet() {
  if (!SHEETS_API_URL.startsWith("http")) return;
  try {
    const res = await fetch(`${SHEETS_API_URL}?action=products`);
    const data = await res.json();
    if (!data.ok || !Array.isArray(data.products)) return;

    products = data.products;
    await localSet("products", products);

    if (authReady) {
      const obj = {};
      products.forEach(p => { obj[p.id] = p; });
      await set(ref(db, "products"), obj);
    }
    render();
    notify(`Excel sincronizado: ${products.length} productos.`);
  } catch (err) {
    console.error("Error leyendo Excel:", err);
    notify("No se pudo leer Google Sheets.");
  }
}

async function pushProductToSheet(product) {
  if (!SHEETS_API_URL.startsWith("http")) return;
  await fetch(SHEETS_API_URL, {
    method: "POST",
    body: JSON.stringify({ action: "upsertProduct", product })
  });
}

async function pushSaleToSheet(sale) {
  if (!SHEETS_API_URL.startsWith("http")) return;
  await fetch(SHEETS_API_URL, {
    method: "POST",
    body: JSON.stringify({ action: "upsertSale", sale })
  });
}

async function deleteSaleFromSheet(id) {
  if (!SHEETS_API_URL.startsWith("http")) return;
  await fetch(SHEETS_API_URL, {
    method: "POST",
    body: JSON.stringify({ action: "deleteSale", id })
  });
}

/* =========================================
   4. RENDER PRODUCTOS Y CARRITO
========================================= */
function renderProducts() {
  const container = $("products");
  if (!container) return;
  const q = ($("search").value || "").trim().toLowerCase();
  container.innerHTML = "";

  products
    .filter(p => p.name.toLowerCase().includes(q) || String(p.id).toLowerCase().includes(q) || String(p.category || "").toLowerCase().includes(q))
    .forEach(p => {
      const btn = document.createElement("button");
      btn.className = "product";
      btn.disabled = Number(p.stock || 0) <= 0;
      btn.innerHTML = `
        <small>${escapeHTML(p.id)} · ${escapeHTML(p.category || "")}</small>
        <strong>${escapeHTML(p.name)}</strong>
        <span class="price">${money(p.price)}</span>
        <small>Stock: ${Number(p.stock || 0)}</small>
      `;
      btn.addEventListener("click", () => addToCart(p.id));
      container.appendChild(btn);
    });

  $("productCount").textContent = products.length;
}

function renderCart() {
  const container = $("cartItems");
  if (!container) return;
  container.innerHTML = cart.length ? "" : `<p class="empty">Agrega o pistolea productos para comenzar.</p>`;

  let total = 0;
  cart.forEach(item => {
    const p = products.find(x => x.id === item.id);
    if (!p) return;
    total += Number(p.price) * item.qty;

    const row = document.createElement("div");
    row.className = "cart-row";
    row.innerHTML = `
      <div><strong>${escapeHTML(p.name)}</strong><small>${money(p.price)} c/u</small></div>
      <div class="qty">
        <button data-a="minus">−</button>
        <span>${item.qty}</span>
        <button data-a="plus">+</button>
      </div>
    `;
    row.querySelector('[data-a="minus"]').addEventListener("click", () => changeQty(item.id, -1));
    row.querySelector('[data-a="plus"]').addEventListener("click", () => changeQty(item.id, 1));
    container.appendChild(row);
  });

  $("cartTotal").textContent = money(total);
}

function addToCart(id) {
  const p = products.find(x => String(x.id) === String(id));
  if (!p) return false;
  const ex = cart.find(x => x.id === p.id);
  if ((ex ? ex.qty : 0) >= Number(p.stock || 0)) {
    notify("Stock insuficiente para " + p.name);
    return false;
  }
  if (ex) ex.qty++;
  else cart.push({ id: p.id, qty: 1 });
  renderCart();
  return true;
}

function changeQty(id, delta) {
  const ex = cart.find(x => x.id === id);
  const p = products.find(x => x.id === id);
  if (!ex || !p) return;
  if (delta > 0 && ex.qty >= Number(p.stock || 0)) return notify("Stock insuficiente.");
  ex.qty += delta;
  if (ex.qty <= 0) cart = cart.filter(x => x.id !== id);
  renderCart();
}

/* =========================================
   5. FINANZAS, F29, 60/20/20 Y GRÁFICOS
========================================= */
function renderFinance() {
  const today = new Date().toLocaleDateString("sv-SE");
  const todaySales = salesCache.filter(s => String(s.date || "").slice(0, 10) === today);
  $("todayTotal").textContent = money(todaySales.reduce((a, s) => a + Number(s.total || 0), 0));
  $("todayCount").textContent = todaySales.length;

  let salesGross = 0;
  let costNet = 0;
  const byCat = {};
  const byPay = {};

  salesCache.forEach(s => {
    const t = Number(s.total || 0);
    salesGross += t;
    byPay[s.payment || "Otro"] = (byPay[s.payment || "Otro"] || 0) + t;
    (s.items || []).forEach(it => {
      costNet += Number(it.costNet || it.cost || 0) * Number(it.qty || 0);
      const cat = it.category || "Otros";
      byCat[cat] = (byCat[cat] || 0) + Number(it.price || 0) * Number(it.qty || 0);
    });
  });

  const ivaSale = Math.round(salesGross * 19 / 119);
  const salesNet = salesGross - ivaSale;
  const ivaBuy = Math.round(costNet * 0.19);
  const f29 = ivaSale - ivaBuy;
  const profit = salesNet - costNet;

  $("finSalesGross").textContent = money(salesGross);
  $("finIvaSale").textContent = money(ivaSale);
  $("finCostNet").textContent = money(costNet);
  $("finIvaBuy").textContent = money(ivaBuy);
  $("finF29").textContent = money(f29);
  $("finProfit").textContent = money(profit);

  const base = Math.max(0, profit);
  $("dist60").textContent = money(base * 0.60);
  $("dist20a").textContent = money(base * 0.20);
  $("dist20b").textContent = money(base * 0.20);

  if (typeof Chart !== "undefined") {
    const catCtx = $("chartCategory");
    if (chartCat) chartCat.destroy();
    chartCat = new Chart(catCtx, {
      type: "doughnut",
      data: {
        labels: Object.keys(byCat),
        datasets: [{ data: Object.values(byCat), backgroundColor: ["#4ade80", "#38bdf8", "#fbbf24", "#f87171", "#a78bfa"] }]
      }
    });

    const payCtx = $("chartPayment");
    if (chartPay) chartPay.destroy();
    chartPay = new Chart(payCtx, {
      type: "bar",
      data: {
        labels: Object.keys(byPay),
        datasets: [{ label: "CLP", data: Object.values(byPay), backgroundColor: "#4ade80" }]
      },
      options: { plugins: { legend: { display: false } } }
    });
  }
}

/* =========================================
   6. HISTORIAL EDITABLE
========================================= */
function renderHistory() {
  const tbody = $("salesHistory");
  if (!tbody) return;
  tbody.innerHTML = "";

  const ordered = salesCache.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  ordered.forEach(s => {
    const tr = document.createElement("tr");
    const detail = (s.items || []).map(it => `${it.name} × ${it.qty}`).join(", ");
    tr.innerHTML = `
      <td>${new Date(s.date).toLocaleString("es-CL")}</td>
      <td>${escapeHTML(detail)}</td>
      <td>${escapeHTML(s.payment)}</td>
      <td>${money(s.total)}</td>
      <td>${s.synced ? "Sincronizada" : "Pendiente"}</td>
      <td>
        <button class="btn-secondary btn-sm" data-edit="${escapeHTML(s.id)}">Editar</button>
        <button class="btn-danger" data-del="${escapeHTML(s.id)}">Eliminar</button>
      </td>
    `;
    tr.querySelector("[data-edit]").addEventListener("click", () => openEditSale(s.id));
    tr.querySelector("[data-del]").addEventListener("click", () => deleteSale(s.id));
    tbody.appendChild(tr);
  });

  $("pendingCount").textContent = `${salesCache.filter(s => !s.synced).length} pendientes`;
  renderFinance();
}

function openEditSale(id) {
  const s = salesCache.find(x => x.id === id);
  if (!s) return;
  $("editSaleId").value = s.id;
  $("editSalePayment").value = s.payment;
  const wrap = $("editSaleItems");
  wrap.innerHTML = "";
  (s.items || []).forEach((it, idx) => {
    const div = document.createElement("div");
    div.className = "cart-row";
    div.innerHTML = `
      <div><strong>${escapeHTML(it.name)}</strong><small>${money(it.price)} c/u</small></div>
      <input type="number" min="0" value="${it.qty}" data-idx="${idx}" style="width:70px;">
    `;
    wrap.appendChild(div);
  });
  $("editSaleModal").classList.add("open");
}

async function saveEditSale() {
  const id = $("editSaleId").value;
  const s = salesCache.find(x => x.id === id);
  if (!s) return;

  s.payment = $("editSalePayment").value;
  const inputs = $("editSaleItems").querySelectorAll("input[data-idx]");
  const newItems = [];
  inputs.forEach(inp => {
    const it = s.items[Number(inp.dataset.idx)];
    const qty = Math.max(0, Number(inp.value) || 0);
    if (qty > 0) newItems.push({ ...it, qty });
  });
  s.items = newItems;
  s.total = newItems.reduce((a, it) => a + Number(it.price) * Number(it.qty), 0);

  await localSet("sales", salesCache);
  if (authReady) await set(ref(db, `sales/${s.id}`), s);
  pushSaleToSheet(s).catch(() => {});

  $("editSaleModal").classList.remove("open");
  renderHistory();
  notify("Venta actualizada.");
}

async function deleteSale(id) {
  if (!confirm("¿Eliminar esta venta y devolver el stock?")) return;
  const s = salesCache.find(x => x.id === id);
  if (!s) return;

  for (const it of s.items || []) {
    const p = products.find(x => x.id === it.id);
    if (p) p.stock = Number(p.stock || 0) + Number(it.qty || 0);
  }
  salesCache = salesCache.filter(x => x.id !== id);
  await localSet("products", products);
  await localSet("sales", salesCache);
  if (authReady) await remove(ref(db, `sales/${id}`));
  deleteSaleFromSheet(id).catch(() => {});
  render();
  notify("Venta eliminada.");
}

/* =========================================
   7. CONFIRMAR VENTA Y SINCRONIZAR
========================================= */
async function confirmSale() {
  if (confirmingSale || !cart.length) return notify("El carrito está vacío.");
  confirmingSale = true;
  $("sellButton").disabled = true;

  try {
    const items = cart.map(c => {
      const p = products.find(x => x.id === c.id);
      return {
        id: p.id, name: p.name, qty: c.qty,
        price: Number(p.price), costNet: Number(p.costNet || p.cost || 0),
        category: p.category || "Otros"
      };
    });

    const sale = {
      id: createId(),
      date: new Date().toISOString(),
      payment: $("payment").value,
      items,
      total: items.reduce((a, it) => a + it.price * it.qty, 0),
      synced: false
    };

    items.forEach(it => {
      const p = products.find(x => x.id === it.id);
      if (p) p.stock = Math.max(0, Number(p.stock || 0) - it.qty);
    });

    salesCache.push(sale);
    await localSet("sales", salesCache);
    await localSet("products", products);
    cart = [];
    render();
    notify("Venta guardada.");

    await syncPendingSales();
  } finally {
    confirmingSale = false;
    $("sellButton").disabled = false;
  }
}

async function syncPendingSales() {
  if (syncing || !authReady || !navigator.onLine || !cloudReady) return;
  syncing = true;
  try {
    for (const sale of salesCache.filter(s => !s.synced)) {
      const result = await runTransaction(ref(db), current => {
        if (!current || !current.products) return current;
        if (current.sales?.[sale.id]) return current;
        for (const it of sale.items) {
          if (current.products[it.id]) {
            current.products[it.id].stock = Math.max(0, Number(current.products[it.id].stock || 0) - it.qty);
          }
        }
        if (!current.sales) current.sales = {};
        current.sales[sale.id] = { ...sale, synced: true };
        return current;
      }, { applyLocally: false });

      if (result.committed) {
        sale.synced = true;
        await localSet("sales", salesCache);
        pushSaleToSheet(sale).catch(() => {});
      }
    }
  } finally {
    syncing = false;
    renderHistory();
  }
}

/* =========================================
   8. ESCÁNER CON CÁMARA (CELULAR)
========================================= */
async function openScanner() {
  $("scannerModal").classList.add("open");
  $("scannerStatus").textContent = "Iniciando cámara...";
  html5Qr = new Html5Qrcode("reader");
  try {
    await html5Qr.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 240, height: 120 } },
      code => {
        const clean = String(code).trim();
        $("scannerStatus").textContent = `Leído: ${clean}`;
        closeScanner();
        if (addToCart(clean)) {
          notify(`Agregado: ${clean}`);
        } else {
          // Si no existe, abre formulario para crearlo con el código listo
          document.querySelector('[data-tab="productsTab"]').click();
          $("pId").value = clean;
          $("pName").focus();
          notify(`Código ${clean} no encontrado. Créalo aquí.`);
        }
      }
    );
  } catch (err) {
    $("scannerStatus").textContent = "No se pudo acceder a la cámara (usa HTTPS).";
  }
}

async function closeScanner() {
  $("scannerModal").classList.remove("open");
  if (html5Qr) {
    try { await html5Qr.stop(); } catch (_) {}
    html5Qr = null;
  }
}

/* =========================================
   9. AGREGAR / EDITAR PRODUCTO
========================================= */
$("productForm").addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("pId").value.trim() || "MAN-" + Date.now();
  const costNet = Number($("pCostNet").value) || 0;
  const product = {
    id,
    name: $("pName").value.trim(),
    category: $("pCategory").value,
    stock: Number($("pStock").value) || 0,
    costNet,
    costGross: Math.round(costNet * 1.19),
    price: Number($("pPrice").value) || 0,
    source: "Manual"
  };

  const idx = products.findIndex(p => p.id === id);
  if (idx >= 0) products[idx] = { ...products[idx], ...product };
  else products.push(product);

  await localSet("products", products);
  if (authReady) await set(ref(db, `products/${id}`), product);
  try {
    await pushProductToSheet(product);
    notify("Producto guardado en POS y Google Sheets.");
  } catch (_) {
    notify("Guardado local/Firebase. Revisa URL de Excel.");
  }
  e.target.reset();
  render();
});

/* =========================================
   10. INICIO Y EVENTOS
========================================= */
function render() {
  renderProducts();
  renderCart();
  renderHistory();
}

document.querySelectorAll(".tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    $(btn.dataset.tab).classList.add("active");
    if (btn.dataset.tab === "financeTab") renderFinance();
  });
});

$("search").addEventListener("input", renderProducts);
$("search").addEventListener("keydown", e => {
  if (e.key === "Enter") {
    const val = $("search").value.trim();
    if (addToCart(val)) $("search").value = "";
  }
});
$("scanButton").addEventListener("click", openScanner);
$("closeScanner").addEventListener("click", closeScanner);
$("sellButton").addEventListener("click", confirmSale);
$("clearButton").addEventListener("click", () => { cart = []; renderCart(); });
$("syncFromSheetBtn").addEventListener("click", syncProductsFromSheet);
$("saveEditSale").addEventListener("click", saveEditSale);
$("cancelEditSale").addEventListener("click", () => $("editSaleModal").classList.remove("open"));

async function startFirebase() {
  try {
    await signInAnonymously(auth);
    authReady = true;
    onValue(ref(db, "products"), async snap => {
      if (!snap.exists()) return;
      products = Object.entries(snap.val()).map(([id, p]) => ({ ...p, id }));
      await localSet("products", products);
      cloudReady = true;
      $("connectionText").textContent = "Conectado";
      $("connectionDot").style.background = "#4ade80";
      render();
      syncPendingSales();
    });
    onValue(ref(db, "sales"), async snap => {
      if (!snap.exists()) return;
      const remote = Object.values(snap.val()).map(s => ({ ...s, synced: true }));
      const byId = new Map(remote.map(s => [s.id, s]));
      salesCache.forEach(s => { if (!s.synced || !byId.has(s.id)) byId.set(s.id, s); });
      salesCache = Array.from(byId.values());
      await localSet("sales", salesCache);
      renderHistory();
    });
  } catch (err) {
    $("connectionText").textContent = "Modo local";
    $("connectionDot").style.background = "orange";
  }
}

products = (await localGet("products")) || [];
salesCache = (await localGet("sales")) || [];
render();
startFirebase();
if (SHEETS_API_URL.startsWith("http")) syncProductsFromSheet();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
