import { initializeApp } from "[https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js](https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js)";
import { getAuth, signInAnonymously } from "[https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js](https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js)";
import { getDatabase, ref, onValue, runTransaction, set, remove } from "[https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js](https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js)";

const SHEETS_API_URL = "[https://script.google.com/macros/s/AKfycbz8oN5foAd_h_RR6DrSSHbJfZXFn911myzIUXGkStLiJVEOHVkEvLAlQdeuNLGvcyDR/exec](https://script.google.com/macros/s/AKfycbz8oN5foAd_h_RR6DrSSHbJfZXFn911myzIUXGkStLiJVEOHVkEvLAlQdeuNLGvcyDR/exec)";

const firebaseConfig = {
  apiKey: "AIzaSyDIiFreyO7w72cMWK7wZpzZLED4oTYp-Sg",
  authDomain: "ventas-1e437.firebaseapp.com",
  databaseURL: "[https://ventas-1e437-default-rtdb.firebaseio.com/](https://ventas-1e437-default-rtdb.firebaseio.com/)",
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
const FAMILIES = ["Carnes", "Alimentos", "Bebidas", "Aseo", "Golosinas", "Otros"];

let products = [];
let salesCache = [];
let cashSessions = [];
let cart = [];
let selectedFamily = null;
let pendingWeightProduct = null;
let editingProductOriginalId = null;
let cloudReady = false;
let authReady = false;
let syncing = false;
let confirmingSale = false;
let scanLocked = false;
let scanMode = "cart"; // "cart" | "product-code"
let html5Qr = null;
let chartCat = null, chartPay = null, chartByDay = null, chartByHour = null;

const $ = id => document.getElementById(id);
const money = v => "$" + Math.round(Number(v || 0)).toLocaleString("es-CL");
const escapeHTML = v => String(v ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
}[c]));
const createId = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + "-" + Math.random().toString(36).slice(2));
const isoDateLocal = d => new Date(d).toLocaleDateString("sv-SE");
const isMobileDevice = () => document.body.dataset.device === "celular";
const isWeightProduct = p =>
  Boolean(p?.byWeight) ||
  String(p?.unit || "").toLowerCase() === "kg" ||
  ["carnes", "carne", "carnicería", "carniceria"].includes(String(p?.category || "").toLowerCase());
const hasRealBarcode = p => {
  const id = String(p?.id || "").trim();
  return Boolean(id) && !id.startsWith("MAN-") && !id.startsWith("VR-");
};

const getProductMargin = p => {
  const priceGross = Number(p?.price || 0);
  const costNet = Number(p?.costNet ?? p?.cost ?? 0);
  if (priceGross <= 0) return { amount: 0, pct: 0 };
  const priceNet = priceGross / 1.19;
  const amount = Math.round(priceNet - costNet);
  const pct = priceNet > 0 ? Math.round((amount / priceNet) * 100) : 0;
  return { amount, pct };
};

const scannerModal = new bootstrap.Modal($("scannerModal"));
const editSaleModal = new bootstrap.Modal($("editSaleModal"));
const widgetModal = new bootstrap.Modal($("widgetModal"));
const weightModal = new bootstrap.Modal($("weightModal"));
const quickSaleModal = new bootstrap.Modal($("quickSaleModal"));
const quickCreateProductModal = new bootstrap.Modal($("quickCreateProductModal"));
const mobileReceiptModalEl = $("mobileReceiptModal");
const mobileReceiptModal = mobileReceiptModalEl ? new bootstrap.Modal(mobileReceiptModalEl) : null;
const bsToast = new bootstrap.Toast($("toast"), { delay: 3500 });

function notify(msg) {
  $("toastMsg").textContent = msg;
  bsToast.show();
}

function openModalOverReceipt(modalInstance) {
  modalInstance.show();
  requestAnimationFrame(() => {
    const backdrops = document.querySelectorAll(".modal-backdrop");
    if (backdrops.length) {
      const last = backdrops[backdrops.length - 1];
      last.style.zIndex = "1075";
    }
  });
}

["quickSaleModal", "quickCreateProductModal", "scannerModal"].forEach(id => {
  $(id)?.addEventListener("hidden.bs.modal", () => {
    if (mobileReceiptModalEl?.classList.contains("show")) {
      document.body.classList.add("modal-open");
    }
  });
});

function detectDeviceMode() {
  const isMobileUA = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const isSmallScreen = window.matchMedia("(max-width: 991.98px)").matches;
  const mode = (isMobileUA || isSmallScreen) ? "Celular" : "PC";
  document.body.dataset.device = mode.toLowerCase();
  if ($("deviceBadge")) {
    $("deviceBadge").innerHTML = mode === "Celular" ? '<i class="bi bi-phone me-1"></i>Celular' : '<i class="bi bi-pc-display me-1"></i>PC';
  }
}

/* IndexedDB */
const localDBPromise = new Promise((resolve, reject) => {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME);
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const localGet = async key => {
  const d = await localDBPromise;
  return new Promise((res, rej) => {
    const r = d.transaction(STORE_NAME).objectStore(STORE_NAME).get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
};

const localSet = async (key, val) => {
  const d = await localDBPromise;
  return new Promise((res, rej) => {
    const tx = d.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(val, key);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
};

/* Google Sheets */
async function syncProductsFromSheet() {
  if (!SHEETS_API_URL.startsWith("http")) return;
  try {
    const data = await (await fetch(`${SHEETS_API_URL}?action=products`)).json();
    if (!data.ok || !Array.isArray(data.products)) return;
    products = data.products;
    await localSet("products", products);
    if (authReady) {
      const obj = {};
      products.forEach(p => { obj[p.id] = p; });
      await set(ref(db, "products"), obj);
    }
    render();
    notify(`Excel sincronizado (${products.length} ítems).`);
  } catch (_) {
    notify("No se pudo sincronizar con Excel.");
  }
}

const postSheet = payload => SHEETS_API_URL.startsWith("http")
  ? fetch(SHEETS_API_URL, { method: "POST", body: JSON.stringify(payload) }).catch(() => {})
  : Promise.resolve();

/* Familias desplegables */
function renderFamilyTabs() {
  const bar = $("familyTabs");
  if (!bar) return;
  const extraFamilies = products.filter(p => !p.ephemeral).map(p => p.category || "Otros").filter(c => !FAMILIES.includes(c));
  const allFamilies = [...FAMILIES, ...new Set(extraFamilies)];

  bar.innerHTML = allFamilies.map(fam => {
    const count = products.filter(p => !p.ephemeral && (p.category || "Otros") === fam).length;
    const isActive = selectedFamily === fam;
    return `
      <button type="button" class="family-card-btn ${isActive ? "active" : ""}" data-fam="${escapeHTML(fam)}">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <i class="bi ${isActive ? "bi-folder2-open text-accent" : "bi-folder text-indigo"} fs-4"></i>
          <span class="badge rounded-pill badge-soft-indigo">${count}</span>
        </div>
        <div class="fw-bold">${escapeHTML(fam)}</div>
        <small class="text-muted">${isActive ? "Desplegado" : "Tocar para ver"}</small>
      </button>
    `;
  }).join("");

  bar.querySelectorAll("[data-fam]").forEach(btn => {
    btn.addEventListener("click", () => {
      const fam = btn.dataset.fam;
      selectedFamily = selectedFamily === fam ? null : fam;
      renderProducts();
    });
  });
}

function renderProducts() {
  renderFamilyTabs();
  renderCatalogEditor();
  renderLowStock();
  const q = ($("search").value || "").trim().toLowerCase();
  const drawer = $("familyDrawer");
  const wrap = $("products");
  $("productCount").textContent = products.filter(p => !p.ephemeral).length;

  const shouldShowDrawer = Boolean(q) || Boolean(selectedFamily);
  if (drawer) drawer.style.display = shouldShowDrawer ? "block" : "none";
  if (!shouldShowDrawer) { wrap.innerHTML = ""; return; }

  const filtered = products.filter(p => {
    if (p.ephemeral) return false;
    const fam = p.category || "Otros";
    const matchFam = q ? true : fam === selectedFamily;
    const matchQ = !q || p.name.toLowerCase().includes(q) || String(p.id).toLowerCase().includes(q) || fam.toLowerCase().includes(q);
    return matchFam && matchQ;
  });

  if ($("activeFamilyTitle")) $("activeFamilyTitle").textContent = q ? `Resultados para "${$("search").value.trim()}"` : selectedFamily;
  if ($("activeFamilyCount")) $("activeFamilyCount").textContent = `${filtered.length} productos`;

  wrap.innerHTML = filtered.length ? "" : `<p class="text-muted small mb-0">No hay productos en esta selección.</p>`;

  filtered.forEach(p => {
    const weightItem = isWeightProduct(p);
    const stockNum = Number(p.stock || 0);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "product-tile";
    btn.disabled = stockNum <= 0;
    btn.innerHTML = `
      <div class="d-flex justify-content-between gap-1 mb-1">
        <span class="badge rounded-pill badge-soft-emerald">${escapeHTML(p.category || "Otros")}</span>
        <small class="text-muted">${weightItem ? `${stockNum.toFixed(2)} kg` : `${stockNum} u.`}</small>
      </div>
      <div class="fw-semibold small text-truncate" title="${escapeHTML(p.name)}">${escapeHTML(p.name)}</div>
      <div class="price mt-2">${money(p.price)}<small class="text-muted fw-normal">${weightItem ? " / kg" : ""}</small></div>
      <small class="text-muted d-block text-truncate">${escapeHTML(p.id)}</small>
    `;
    btn.addEventListener("click", () => {
      if (weightItem) openWeightModal(p);
      else addToCart(p.id);
    });
    wrap.appendChild(btn);
  });
}

async function deleteProductCatalog(id) {
  const prod = products.find(p => String(p.id) === String(id));
  if (!prod) return;
  const ok = confirm(`¿Eliminar "${prod.name}" (${prod.id}) del catálogo? Esta acción lo quitará de la app, Firebase y Excel.`);
  if (!ok) return;

  products = products.filter(p => String(p.id) !== String(id));
  cart = cart.filter(c => String(c.id) !== String(id));
  if (String(editingProductOriginalId) === String(id)) {
    editingProductOriginalId = null;
    $("productForm")?.reset();
  }

  await localSet("products", products.filter(p => !p.ephemeral));
  if (authReady) await remove(ref(db, `products/${id}`));
  await postSheet({ action: "deleteProduct", id });
  render();
  notify(`Eliminado: ${prod.name}`);
}

function renderCatalogEditor() {
  const wrap = $("catalogTableWrap");
  if (!wrap) return;
  const q = ($("catalogSearch")?.value || "").trim().toLowerCase();
  const onlyMissing = Boolean($("onlyMissingBarcode")?.checked);
  const onlyOut = Boolean($("onlyOutOfStock")?.checked);

  const list = products
    .filter(p => !p.ephemeral)
    .filter(p => {
      if (onlyMissing && hasRealBarcode(p)) return false;
      if (onlyOut && Number(p.stock || 0) > 0) return false;
      if (!q) return true;
      return String(p.name || "").toLowerCase().includes(q)
        || String(p.id || "").toLowerCase().includes(q)
        || String(p.category || "").toLowerCase().includes(q);
    })
    .slice(0, 120);

  if (!list.length) {
    wrap.innerHTML = `<p class="text-muted small mb-0">No hay productos que coincidan con el filtro.</p>`;
    return;
  }

  wrap.innerHTML = `
    <table class="table table-hover align-middle mb-0 small">
      <thead>
        <tr>
          <th>Código</th>
          <th>Producto</th>
          <th>Familia</th>
          <th class="text-end">Stock</th>
          <th class="text-end">Costo</th>
          <th class="text-end">Precio Venta</th>
          <th class="text-end">Margen</th>
          <th class="text-end">Acciones</th>
        </tr>
      </thead>
      <tbody>
        ${list.map(p => {
          const missing = !hasRealBarcode(p);
          const stockNum = Number(p.stock || 0);
          const outOfStock = stockNum <= 0;
          const costNet = Number(p.costNet ?? p.cost ?? 0);
          const margin = getProductMargin(p);
          const marginClass = margin.amount < 0 ? "text-danger" : margin.pct < 15 ? "text-warning" : "text-success";
          const unitSuffix = isWeightProduct(p) ? "/kg" : "";
          return `
            <tr>
              <td class="text-nowrap">${missing ? '<span class="badge text-bg-warning text-dark">Sin código</span>' : `<code>${escapeHTML(p.id)}</code>`}</td>
              <td class="fw-semibold">${escapeHTML(p.name)}</td>
              <td>${escapeHTML(p.category || "Otros")}</td>
              <td class="text-end text-nowrap">${outOfStock ? '<span class="badge text-bg-danger">Sin stock</span>' : (isWeightProduct(p) ? stockNum.toFixed(2) + " kg" : stockNum + " u.")}</td>
              <td class="text-end text-muted text-nowrap">${money(costNet)}</td>
              <td class="text-end fw-bold text-accent text-nowrap">${money(p.price)}${unitSuffix}</td>
              <td class="text-end text-nowrap"><span class="fw-bold ${marginClass}">${money(margin.amount)}</span> <small class="text-muted">(${margin.pct}%)</small></td>
              <td class="text-end text-nowrap">
                <button type="button" class="btn btn-sm btn-outline-primary me-1" data-scan-prod="${escapeHTML(p.id)}" title="Pistolear código">
                  <i class="bi bi-upc-scan"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-dark me-1" data-edit-prod="${escapeHTML(p.id)}" title="Editar">
                  <i class="bi bi-pencil"></i>
                </button>
                ${outOfStock ? `<button type="button" class="btn btn-sm btn-outline-danger" data-del-prod="${escapeHTML(p.id)}" title="Eliminar producto sin stock"><i class="bi bi-trash"></i></button>` : ""}
              </td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;

  wrap.querySelectorAll("[data-edit-prod]").forEach(btn => {
    btn.addEventListener("click", () => {
      const p = products.find(x => String(x.id) === String(btn.dataset.editProd));
      if (!p) return;
      editingProductOriginalId = p.id;
      $("pId").value = hasRealBarcode(p) ? p.id : "";
      $("pName").value = p.name || "";
      $("pCategory").value = FAMILIES.includes(p.category) ? p.category : "Otros";
      $("pStock").value = Number(p.stock || 0);
      $("pCostNet").value = Number(p.costNet ?? p.cost ?? 0);
      $("pPrice").value = Number(p.price || 0);
      $("productForm").scrollIntoView({ behavior: "smooth", block: "center" });
      notify(`Editando: ${p.name}`);
    });
  });

  wrap.querySelectorAll("[data-scan-prod]").forEach(btn => {
    btn.addEventListener("click", () => {
      const p = products.find(x => String(x.id) === String(btn.dataset.scanProd));
      if (!p) return;
      editingProductOriginalId = p.id;
      $("pId").value = hasRealBarcode(p) ? p.id : "";
      $("pName").value = p.name || "";
      $("pCategory").value = FAMILIES.includes(p.category) ? p.category : "Otros";
      $("pStock").value = Number(p.stock || 0);
      $("pCostNet").value = Number(p.costNet ?? p.cost ?? 0);
      $("pPrice").value = Number(p.price || 0);
      startScanner("product-code", `Pistolea el código para "${p.name}"...`);
    });
  });

  wrap.querySelectorAll("[data-del-prod]").forEach(btn => {
    btn.addEventListener("click", () => deleteProductCatalog(btn.dataset.delProd));
  });
}

$("catalogSearch")?.addEventListener("input", renderCatalogEditor);
$("onlyMissingBarcode")?.addEventListener("change", renderCatalogEditor);
$("onlyOutOfStock")?.addEventListener("change", renderCatalogEditor);

function renderLowStock() {
  const wrap = $("lowStockList");
  if (!wrap) return;
  const low = products.filter(p => !p.ephemeral && Number(p.stock || 0) <= 2).sort((a, b) => Number(a.stock || 0) - Number(b.stock || 0));
  if (!low.length) {
    wrap.innerHTML = `<p class="text-muted small mb-0">Todo el catálogo tiene stock mayor a 2.</p>`;
    return;
  }
  wrap.innerHTML = `
    <table class="table table-hover align-middle mb-0 small">
      <thead><tr><th>Producto</th><th>Familia</th><th class="text-end">Stock</th></tr></thead>
      <tbody>
        ${low.map(p => {
          const w = isWeightProduct(p);
          const s = Number(p.stock || 0);
          return `<tr>
            <td class="fw-semibold">${escapeHTML(p.name)}</td>
            <td>${escapeHTML(p.category || "Otros")}</td>
            <td class="text-end"><span class="badge ${s <= 0 ? "text-bg-danger" : "text-bg-warning text-dark"}">${w ? `${s.toFixed(2)} kg` : `${s} u.`}</span></td>
          </tr>`;
        }).join("")}
      </tbody>
    </table>
  `;
}

$("copyRestockBtn")?.addEventListener("click", () => {
  const low = products.filter(p => !p.ephemeral && Number(p.stock || 0) <= 2).sort((a, b) => Number(a.stock || 0) - Number(b.stock || 0));
  if (!low.length) return notify("No hay productos con stock crítico.");
  const text = "*Lista de reposición:*\n" + low.map(p => `• ${p.name} (${isWeightProduct(p) ? Number(p.stock || 0).toFixed(2) + " kg" : Number(p.stock || 0) + " u."})`).join("\n");
  navigator.clipboard?.writeText(text).then(() => notify("Lista copiada para WhatsApp.")).catch(() => notify("No se pudo copiar."));
});

/* Venta por gramos (Carnes) */
function openWeightModal(p) {
  pendingWeightProduct = p;
  $("wProductName").textContent = p.name;
  $("wPricePerKg").textContent = money(p.price);
  $("wStockKg").textContent = `${Number(p.stock || 0).toFixed(2)} kg`;
  $("wGrams").value = "500";
  syncWeightFromGrams();
  weightModal.show();
}

function syncWeightFromGrams() {
  if (!pendingWeightProduct) return;
  const g = Math.max(0, Number($("wGrams").value) || 0);
  const total = Math.round((g / 1000) * Number(pendingWeightProduct.price || 0));
  $("wMoney").value = total || "";
  $("wCalculatedTotal").textContent = money(total);
}

function syncWeightFromMoney() {
  if (!pendingWeightProduct) return;
  const amt = Math.max(0, Number($("wMoney").value) || 0);
  const pricePerKg = Number(pendingWeightProduct.price || 0);
  const grams = pricePerKg > 0 ? Math.round((amt / pricePerKg) * 1000) : 0;
  $("wGrams").value = grams || "";
  $("wCalculatedTotal").textContent = money(amt);
}

$("wGrams")?.addEventListener("input", syncWeightFromGrams);
$("wMoney")?.addEventListener("input", syncWeightFromMoney);
document.querySelectorAll(".quick-grams").forEach(btn => {
  btn.addEventListener("click", () => { $("wGrams").value = btn.dataset.g; syncWeightFromGrams(); });
});

$("confirmWeightBtn")?.addEventListener("click", () => {
  if (!pendingWeightProduct) return;
  const grams = Math.max(0, Number($("wGrams").value) || 0);
  const kg = grams / 1000;
  if (kg <= 0) return notify("Ingresa una cantidad en gramos válida.");
  const stockKg = Number(pendingWeightProduct.stock || 0);
  const currentKg = cart.filter(x => x.id === pendingWeightProduct.id).reduce((a, x) => a + Number(x.qty || 0), 0);
  if (currentKg + kg > stockKg + 0.0001) return notify(`Stock insuficiente para ${pendingWeightProduct.name}.`);

  const totalPrice = Math.round(kg * Number(pendingWeightProduct.price || 0));
  cart.push({ key: createId(), id: pendingWeightProduct.id, qty: kg, grams, isWeight: true, customPrice: totalPrice / kg });
  weightModal.hide();
  pendingWeightProduct = null;
  renderCart();
});

/* Boleta editable y eliminable antes de pagar */
function getCartTotal() {
  return cart.reduce((sum, it) => {
    const p = products.find(x => x.id === it.id);
    if (!p) return sum;
    const unitPrice = it.customPrice !== undefined ? Number(it.customPrice) : Number(p.price);
    return sum + Math.round(unitPrice * Number(it.qty || 0));
  }, 0);
}

function updatePaymentUI() {
  const pay = $("payment").value;
  $("cashChangeBox").style.display = pay === "Efectivo" ? "block" : "none";
  $("saleCustomerBox").style.display = pay === "Por cobrar" ? "block" : "none";
  updateCashChange();
}

function updateCashChange() {
  const total = getCartTotal();
  const given = Number($("cashGiven").value) || 0;
  if (!given) {
    $("cashChangeOut").textContent = "$0";
    $("cashChangeOut").className = "fs-5 text-indigo";
    return;
  }
  const diff = given - total;
  $("cashChangeOut").textContent = diff >= 0 ? money(diff) : `Faltan ${money(Math.abs(diff))}`;
  $("cashChangeOut").className = diff >= 0 ? "fs-5 text-accent" : "fs-5 text-danger";
}

function renderCart() {
  const wrap = $("cartItems");
  if (!cart.length) {
    wrap.innerHTML = `<p class="text-muted text-center py-4 mb-0">Agrega o pistolea productos para comenzar.</p>`;
    $("cartTotal").textContent = "$0"; $("cartNet").textContent = "$0"; $("cartIva").textContent = "$0";
    $("receiptCount").textContent = "0 ítems";
    $("mobileBarItems").textContent = selectedFamily ? `0 ítems · ${selectedFamily}` : "0 ítems";
    $("mobileBarTotal").textContent = "$0";
    $("receiptFolio").textContent = `Folio #${String(salesCache.length + 1).padStart(4, "0")}`;
    $("receiptClock").textContent = new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
    updateCashChange();
    return;
  }

  wrap.innerHTML = "";
  let total = 0;

  cart.forEach(it => {
    const p = products.find(x => x.id === it.id);
    if (!p) return;
    const key = it.key || it.id;
    const basePrice = Number(p.price || 0);
    const hasCustom = !it.ephemeral && it.customPrice !== undefined && Number(it.customPrice) !== basePrice;
    const unitPrice = it.customPrice !== undefined ? Number(it.customPrice) : basePrice;
    const lineTotal = Math.round(unitPrice * Number(it.qty || 0));
    total += lineTotal;

    const row = document.createElement("div");
    row.className = "d-flex justify-content-between align-items-center py-2 border-bottom gap-2";
    const label = it.isWeight ? `${p.name} (${it.grams} g)` : p.name;
    const qtyText = it.isWeight ? `${Number(it.qty).toFixed(3)} kg` : `${it.qty}`;

    row.innerHTML = `
      <div class="me-1 overflow-hidden flex-grow-1">
        <div class="fw-semibold small text-truncate">${escapeHTML(label)}</div>
        <small class="text-muted d-flex flex-wrap align-items-center gap-1">
          <span class="cart-price-btn ${hasCustom ? "text-amber" : "text-indigo"}" data-edit-price="${escapeHTML(key)}" title="Editar precio solo en esta boleta">${money(unitPrice)}</span>${it.isWeight ? "/kg" : " c/u"}
          ${hasCustom ? `<button type="button" class="btn btn-link btn-sm p-0 text-secondary" data-reset-price="${escapeHTML(key)}" title="Restaurar precio original">↺</button>` : ""}
          <span>· <strong>${money(lineTotal)}</strong></span>
        </small>
      </div>
      <div class="d-flex align-items-center gap-1 flex-shrink-0">
        ${it.isWeight
          ? `<button type="button" class="btn btn-sm btn-outline-primary" data-edit-grams="${escapeHTML(key)}" title="Editar gramos">${it.grams}g</button>`
          : `<div class="btn-group btn-group-sm">
               <button type="button" class="btn btn-outline-secondary" data-d="-1">−</button>
               <button type="button" class="btn btn-light border" data-edit-qty="${escapeHTML(key)}" style="min-width:34px;" title="Escribir cantidad">${qtyText}</button>
               <button type="button" class="btn btn-outline-secondary" data-d="1">+</button>
             </div>`
        }
        <button type="button" class="btn btn-sm btn-outline-danger" data-rm="${escapeHTML(key)}" title="Eliminar ítem de la boleta">
          <i class="bi bi-trash"></i>
        </button>
      </div>
    `;

    row.querySelector('[data-d="-1"]')?.addEventListener("click", () => changeQty(p.id, -1));
    row.querySelector('[data-d="1"]')?.addEventListener("click", () => changeQty(p.id, 1));
    row.querySelector("[data-edit-qty]")?.addEventListener("click", () => {
      const val = prompt(`Cantidad para "${p.name}" (Stock: ${Number(p.stock || 0)}):`, it.qty);
      if (val === null) return;
      const qty = Math.floor(Number(val));
      if (Number.isNaN(qty)) return;
      if (qty <= 0) { cart = cart.filter(x => (x.key || x.id) !== key); renderCart(); return; }
      if (!it.ephemeral && qty > Number(p.stock || 0)) return notify("Stock insuficiente.");
      it.qty = qty; renderCart();
    });
    row.querySelector("[data-edit-grams]")?.addEventListener("click", () => {
      const val = prompt(`Gramos para "${p.name}":`, it.grams);
      if (val === null) return;
      const grams = Math.round(Number(val));
      if (Number.isNaN(grams) || grams <= 0) return notify("Ingresa gramos válidos.");
      const kg = grams / 1000;
      const otherKg = cart.filter(x => x.id === p.id && (x.key || x.id) !== key).reduce((a, x) => a + Number(x.qty || 0), 0);
      if (otherKg + kg > Number(p.stock || 0) + 0.0001) return notify("Stock insuficiente.");
      it.grams = grams; it.qty = kg; it.customPrice = Math.round(kg * basePrice) / kg; renderCart();
    });
    row.querySelector("[data-edit-price]")?.addEventListener("click", () => {
      const val = prompt(`Precio especial para "${p.name}" en esta boleta:`, Math.round(unitPrice));
      if (val === null) return;
      const num = Math.max(0, Number(val));
      if (!Number.isNaN(num)) { it.customPrice = num; renderCart(); }
    });
    row.querySelector("[data-reset-price]")?.addEventListener("click", () => { delete it.customPrice; renderCart(); });
    row.querySelector("[data-rm]")?.addEventListener("click", () => {
      cart = cart.filter(x => (x.key || x.id) !== key); renderCart(); notify(`Quitado: ${p.name}`);
    });
    wrap.appendChild(row);
  });

  const iva = Math.round(total * 19 / 119);
  const net = total - iva;
  $("cartTotal").textContent = money(total); $("cartNet").textContent = money(net); $("cartIva").textContent = money(iva);
  $("receiptCount").textContent = `${cart.length} ítems`;
  $("receiptFolio").textContent = `Folio #${String(salesCache.length + 1).padStart(4, "0")}`;
  $("receiptClock").textContent = new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  $("mobileBarItems").textContent = selectedFamily ? `${cart.length} ítems · ${selectedFamily}` : `${cart.length} ítems`;
  $("mobileBarTotal").textContent = money(total);
  updateCashChange();
}

function addToCart(id) {
  const p = products.find(x => String(x.id) === String(id));
  if (!p) return false;
  if (isWeightProduct(p)) { openWeightModal(p); return true; }
  const ex = cart.find(x => x.id === p.id && !x.isWeight);
  if (!p.ephemeral && (ex ? ex.qty : 0) >= Number(p.stock || 0)) { notify("Stock insuficiente para " + p.name); return false; }
  if (ex) ex.qty++;
  else cart.push({ key: p.id, id: p.id, qty: 1 });
  renderCart();
  return true;
}

function changeQty(id, delta) {
  const ex = cart.find(x => x.id === id && !x.isWeight);
  const p = products.find(x => x.id === id);
  if (!ex || !p) return;
  if (!p.ephemeral && delta > 0 && ex.qty >= Number(p.stock || 0)) return notify("Stock insuficiente.");
  ex.qty += delta;
  if (ex.qty <= 0) cart = cart.filter(x => !(x.id === id && !x.isWeight));
  renderCart();
}

/* Impresión */
function printReceiptData(sale) {
  const items = sale.items || [];
  const total = Number(sale.total || 0);
  const iva = Math.round(total * 19 / 119);
  const net = total - iva;
  $("printTicket").innerHTML = `
    <div style="text-align:center;"><strong>LA CROSTA / CAJA POS</strong><br>${new Date(sale.date || Date.now()).toLocaleString("es-CL")}</div>
    <hr>
    ${items.map(i => `<div style="display:flex;justify-content:space-between;"><span>${escapeHTML(i.name)}${i.grams ? ` (${i.grams}g)` : ` x${i.qty}`}</span><span>${money(i.price * i.qty)}</span></div>`).join("")}
    <hr>
    <div style="display:flex;justify-content:space-between;"><span>Neto:</span><span>${money(net)}</span></div>
    <div style="display:flex;justify-content:space-between;"><span>IVA 19%:</span><span>${money(iva)}</span></div>
    <div style="display:flex;justify-content:space-between;font-weight:bold;font-size:14px;"><span>TOTAL:</span><span>${money(total)}</span></div>
    <div style="margin-top:4px;">Pago: ${escapeHTML(sale.payment)}${sale.customer ? " · " + escapeHTML(sale.customer) : ""}</div>
  `;
  window.print();
}

$("printCurrentBtn")?.addEventListener("click", () => {
  if (!cart.length) return notify("La boleta está vacía.");
  const items = cart.map(c => {
    const p = products.find(x => x.id === c.id);
    const price = c.customPrice !== undefined ? Number(c.customPrice) : Number(p.price);
    return { name: p.name, qty: c.qty, grams: c.grams, price };
  });
  printReceiptData({ date: new Date().toISOString(), payment: $("payment").value, customer: $("saleCustomer").value.trim(), items, total: getCartTotal() });
});

/* Finanzas, Gastos & Gráficos */
function computeMetrics() {
  const today = isoDateLocal(Date.now());
  const todaySales = salesCache.filter(s => isoDateLocal(s.date || "") === today);
  const todayTotal = todaySales.reduce((a, s) => a + Number(s.total || 0), 0);

  let salesGross = 0, costNet = 0;
  const byCat = {}, byPay = {}, byDay = {};
  const byHour = Array.from({ length: 24 }, () => 0);

  salesCache.forEach(s => {
    const t = Number(s.total || 0);
    salesGross += t;
    byPay[s.payment || "Otro"] = (byPay[s.payment || "Otro"] || 0) + t;
    const dt = new Date(s.date || "");
    if (!Number.isNaN(dt.getTime())) {
      const dayKey = isoDateLocal(dt).slice(5);
      byDay[dayKey] = (byDay[dayKey] || 0) + t;
      byHour[dt.getHours()] += t;
    }
    (s.items || []).forEach(it => {
      const prod = products.find(p => String(p.id) === String(it.id));
      const itemCostNet = Number(it.costNet ?? it.cost ?? prod?.costNet ?? prod?.cost ?? 0);
      costNet += itemCostNet * Number(it.qty || 0);
      const cat = it.category || prod?.category || "Otros";
      byCat[cat] = (byCat[cat] || 0) + Number(it.price || 0) * Number(it.qty || 0);
    });
  });

  let totalExpenses = 0, expServices = 0, expFuel = 0;
  cashSessions.forEach(s => {
    (s.movements || []).forEach(m => {
      if (m.type === "out") {
        const amt = Number(m.amount || 0);
        totalExpenses += amt;
        if (m.category === "Servicios") expServices += amt;
        if (m.category === "Petroleo") expFuel += amt;
      }
    });
  });

  const ivaSale = Math.round(salesGross * 19 / 119);
  const ivaBuy = Math.round(costNet * 0.19);
  const f29 = ivaSale - ivaBuy;
  const grossProfit = (salesGross - ivaSale) - costNet;
  const profit = grossProfit - totalExpenses;
  const base = Math.max(0, grossProfit);
  const otherExp = totalExpenses - expServices - expFuel;

  return {
    todaySales, todayTotal, salesGross, costNet, ivaSale, ivaBuy, f29, profit, totalExpenses,
    dist60: Math.max(0, base * 0.60 - otherExp),
    dist20a: Math.max(0, base * 0.20 - expServices),
    dist20b: Math.max(0, base * 0.20 - expFuel),
    byCat, byPay, byDay, byHour
  };
}

function renderTopProducts() {
  const tbody = $("topProductsBody");
  if (!tbody) return;
  const stats = new Map();
  salesCache.forEach(sale => {
    (sale.items || []).forEach(it => {
      const id = String(it.id || it.name);
      const prod = products.find(p => String(p.id) === id);
      const qty = Number(it.qty || 0);
      const price = Number(it.price || 0);
      const costNet = Number(it.costNet ?? it.cost ?? prod?.costNet ?? prod?.cost ?? 0);
      const revenue = price * qty;
      const profit = (revenue - Math.round(revenue * 19 / 119)) - (costNet * qty);
      const prev = stats.get(id) || { id, name: it.name || prod?.name || id, qty: 0, revenue: 0, profit: 0, isWeight: Boolean(it.grams) };
      prev.qty += qty; prev.revenue += revenue; prev.profit += profit;
      stats.set(id, prev);
    });
  });

  const orderBy = $("topOrderBy")?.value || "profit";
  const rows = Array.from(stats.values()).sort((a, b) => (b[orderBy] - a[orderBy]) || (b.qty - a.qty)).slice(0, 10);
  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">Aún no hay ventas registradas.</td></tr>`; return; }

  tbody.innerHTML = rows.map((r, i) => {
    const prod = products.find(p => String(p.id) === r.id);
    const w = prod ? isWeightProduct(prod) : r.isWeight;
    const stock = Number(prod?.stock ?? 0);
    const badge = stock <= 0 ? "text-bg-danger" : stock <= 2 ? "text-bg-warning text-dark" : "text-bg-success";
    return `<tr>
      <td class="text-muted">${i + 1}</td>
      <td class="fw-semibold">${escapeHTML(r.name)}</td>
      <td class="text-end">${w ? `${r.qty.toFixed(2)} kg` : r.qty}</td>
      <td class="text-end">${money(r.revenue)}</td>
      <td class="text-end fw-bold ${r.profit >= 0 ? "text-accent" : "text-danger"}">${money(r.profit)}</td>
      <td class="text-end">${prod?.ephemeral ? '<span class="badge text-bg-light border">Rápida</span>' : `<span class="badge ${badge}">${w ? `${stock.toFixed(2)} kg` : `${stock} u.`}</span>`}</td>
    </tr>`;
  }).join("");
}

function renderFinance() {
  const m = computeMetrics();
  $("todayTotal").textContent = money(m.todayTotal);
  $("todayCount").textContent = m.todaySales.length;
  $("widgetProfit60").textContent = money(m.dist60);
  $("finSalesGross").textContent = money(m.salesGross);
  $("finIvaSale").textContent = money(m.ivaSale);
  $("finCostNet").textContent = money(m.costNet);
  $("finExpenses").textContent = money(m.totalExpenses);
  $("finF29").textContent = money(m.f29);
  $("finProfit").textContent = money(m.profit);
  $("dist60").textContent = money(m.dist60);
  $("dist20a").textContent = money(m.dist20a);
  $("dist20b").textContent = money(m.dist20b);

  renderTopProducts();
  if (typeof Chart === "undefined") return;
  chartCat?.destroy(); chartPay?.destroy(); chartByDay?.destroy(); chartByHour?.destroy();
  const baseOpts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } };

  const catLabels = Object.keys(m.byCat);
  chartCat = new Chart($("chartCategory"), {
    type: "doughnut",
    data: { labels: catLabels, datasets: [{ data: Object.values(m.byCat), backgroundColor: ["#f43f5e", "#10b981", "#4f46e5", "#f59e0b", "#8b5cf6", "#06b6d4"] }] },
    options: {
      ...baseOpts, cutout: "62%",
      onClick: (_, els) => {
        if (!els.length) return;
        selectedFamily = catLabels[els[0].index];
        document.querySelector('[data-bs-target="#tab-pos"]').click();
        renderProducts();
      }
    }
  });
  chartPay = new Chart($("chartPayment"), { type: "bar", data: { labels: Object.keys(m.byPay), datasets: [{ data: Object.values(m.byPay), backgroundColor: "#10b981", borderRadius: 6 }] }, options: baseOpts });
  const dayEntries = Object.entries(m.byDay).sort((a, b) => a[0].localeCompare(b[0])).slice(-7);
  chartByDay = new Chart($("chartByDay"), { type: "line", data: { labels: dayEntries.map(e => e[0]), datasets: [{ data: dayEntries.map(e => e[1]), borderColor: "#4f46e5", backgroundColor: "rgba(79, 70, 229, 0.16)", fill: true, tension: 0.35, pointRadius: 3 }] }, options: baseOpts });
  const activeHours = m.byHour.map((v, h) => ({ h, v })).filter(x => x.v > 0);
  chartByHour = new Chart($("chartByHour"), {
    type: "bar",
    data: {
      labels: (activeHours.length ? activeHours : [{ h: 9, v: 0 }, { h: 14, v: 0 }, { h: 20, v: 0 }]).map(x => `${String(x.h).padStart(2, "0")}h`),
      datasets: [{ data: (activeHours.length ? activeHours : [{ v: 0 }, { v: 0 }, { v: 0 }]).map(x => x.v), backgroundColor: "#f59e0b", borderRadius: 5 }]
    },
    options: baseOpts
  });
}

/* Widgets */
document.querySelectorAll("[data-widget]").forEach(el => {
  el.addEventListener("click", () => {
    const m = computeMetrics();
    const type = el.dataset.widget;
    let title = "Detalle", body = "";
    if (type === "today") {
      title = "Desglose de ventas de hoy";
      body = `<p class="text-muted">Total hoy: <strong class="text-accent">${money(m.todayTotal)}</strong> en ${m.todaySales.length} boletas.</p>` +
        `<ul class="list-group list-group-flush">${m.todaySales.map(s => `<li class="list-group-item d-flex justify-content-between"><span>${escapeHTML(s.payment)} · ${new Date(s.date).toLocaleTimeString("es-CL")}</span><strong>${money(s.total)}</strong></li>`).join("") || "<li class='list-group-item text-muted'>Sin ventas hoy.</li>"}</ul>`;
    } else if (type === "tx") {
      const avg = m.todaySales.length ? m.todayTotal / m.todaySales.length : 0;
      title = "Métricas de transacciones";
      body = `<p>Ticket promedio hoy: <strong class="text-indigo">${money(avg)}</strong></p>` + Object.entries(m.byPay).map(([k, v]) => `<div class="d-flex justify-content-between py-1"><span>${escapeHTML(k)}</span><strong>${money(v)}</strong></div>`).join("");
    } else if (type === "stock") {
      const realProducts = products.filter(p => !p.ephemeral);
      const invValue = realProducts.reduce((a, p) => a + Number(p.stock || 0) * Number(p.price || 0), 0);
      const zeroStock = realProducts.filter(p => Number(p.stock || 0) <= 0);
      title = "Salud del inventario (Excel)";
      body = `<p>Valorización a precio venta: <strong class="text-accent">${money(invValue)}</strong></p><p>Sin stock: <strong class="text-amber">${zeroStock.length}</strong></p>`;
    } else if (type === "split") {
      title = "Distribución disponible 60 / 20 / 20";
      body = `<div class="vstack gap-2"><div class="d-flex justify-content-between"><span>60% Utilidad Neta</span><strong class="text-accent">${money(m.dist60)}</strong></div><div class="d-flex justify-content-between"><span>20% Agua y Luz</span><strong class="text-indigo">${money(m.dist20a)}</strong></div><div class="d-flex justify-content-between"><span>20% Petróleo</span><strong class="text-amber">${money(m.dist20b)}</strong></div></div>`;
    } else if (type === "f29") {
      title = "Resumen F29 Estimado";
      body = `<div class="vstack gap-2"><div class="d-flex justify-content-between"><span>IVA Débito</span><strong>${money(m.ivaSale)}</strong></div><div class="d-flex justify-content-between"><span>IVA Crédito</span><strong>${money(m.ivaBuy)}</strong></div><div class="d-flex justify-content-between"><span>Gastos Caja</span><strong class="text-danger">${money(m.totalExpenses)}</strong></div><hr><div class="d-flex justify-content-between fs-5"><span>F29 Estimado</span><strong class="text-amber">${money(m.f29)}</strong></div></div>`;
    }
    $("widgetModalTitle").textContent = title;
    $("widgetModalBody").innerHTML = body;
    widgetModal.show();
  });
});

/* Historial + Filtro por Fecha */
function getFilteredSales() {
  const from = $("histDateFrom")?.value || "";
  const to = $("histDateTo")?.value || "";
  return salesCache
    .filter(s => {
      const d = isoDateLocal(s.date || "");
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function renderHistory() {
  const tbody = $("salesHistory");
  tbody.innerHTML = "";
  $("receivableBadge").textContent = `${salesCache.filter(s => s.payment === "Por cobrar").length} por cobrar`;
  $("pendingCount").textContent = `${salesCache.filter(s => !s.synced).length} pendientes`;

  const list = getFilteredSales();
  const totalFiltered = list.reduce((a, s) => a + Number(s.total || 0), 0);
  if ($("historySummary")) {
    const from = $("histDateFrom")?.value || "";
    const to = $("histDateTo")?.value || "";
    const rangeLabel = (from || to) ? `Filtro ${from || "inicio"} → ${to || "hoy"}` : "Todas las ventas";
    $("historySummary").textContent = `${rangeLabel} · ${list.length} ventas · Total: ${money(totalFiltered)}`;
  }

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">No hay ventas en el rango seleccionado.</td></tr>`;
    renderFinance(); renderCashBox();
    return;
  }

  list.forEach(s => {
    const tr = document.createElement("tr");
    const detail = (s.items || []).map(it => it.grams ? `${it.name} (${it.grams} g)` : `${it.name} × ${it.qty}`).join(", ") + (s.customer ? ` (${s.customer})` : "");
    const payBadge = s.payment === "Por cobrar" ? "text-bg-danger" : "badge-soft-indigo";
    tr.innerHTML = `
      <td class="small text-nowrap">${new Date(s.date).toLocaleString("es-CL")}</td>
      <td class="small">${escapeHTML(detail)}</td>
      <td><span class="badge ${payBadge}">${escapeHTML(s.payment)}</span></td>
      <td class="fw-bold text-accent text-nowrap">${money(s.total)}</td>
      <td><span class="badge ${s.synced ? "text-bg-success" : "text-bg-warning text-dark"}">${s.synced ? "Sincronizada" : "Pendiente"}</span></td>
      <td class="text-nowrap">
        ${s.payment === "Por cobrar" ? `<button class="btn btn-sm btn-outline-success me-1" data-paid="${escapeHTML(s.id)}" title="Marcar pagado"><i class="bi bi-check-lg"></i></button>` : ""}
        <button class="btn btn-sm btn-outline-primary me-1" data-print="${escapeHTML(s.id)}" title="Reimprimir"><i class="bi bi-printer"></i></button>
        <button class="btn btn-sm btn-outline-dark me-1" data-edit="${escapeHTML(s.id)}" title="Editar"><i class="bi bi-pencil"></i></button>
        <button class="btn btn-sm btn-outline-danger" data-del="${escapeHTML(s.id)}" title="Eliminar"><i class="bi bi-trash"></i></button>
      </td>
    `;
    tr.querySelector("[data-paid]")?.addEventListener("click", async () => {
      s.payment = "Transferencia";
      await localSet("sales", salesCache);
      if (authReady) await set(ref(db, `sales/${s.id}`), s);
      await postSheet({ action: "upsertSale", sale: s });
      renderHistory(); notify("Venta marcada como pagada (Transferencia).");
    });
    tr.querySelector("[data-print]").addEventListener("click", () => printReceiptData(s));
    tr.querySelector("[data-edit]").addEventListener("click", () => openEditSale(s.id));
    tr.querySelector("[data-del]").addEventListener("click", () => deleteSale(s.id));
    tbody.appendChild(tr);
  });
  renderFinance(); renderCashBox();
}

$("histDateFrom")?.addEventListener("change", renderHistory);
$("histDateTo")?.addEventListener("change", renderHistory);
document.querySelectorAll("[data-range]").forEach(btn => {
  btn.addEventListener("click", () => {
    const r = btn.dataset.range;
    const now = new Date();
    const today = isoDateLocal(now);
    if (r === "today") { $("histDateFrom").value = today; $("histDateTo").value = today; }
    else if (r === "yesterday") {
      const y = new Date(now.getTime() - 86400000);
      $("histDateFrom").value = isoDateLocal(y); $("histDateTo").value = isoDateLocal(y);
    } else if (r === "7d") {
      const past = new Date(now.getTime() - 6 * 86400000);
      $("histDateFrom").value = isoDateLocal(past); $("histDateTo").value = today;
    }
    renderHistory();
  });
});
$("clearHistoryFilterBtn")?.addEventListener("click", () => {
  $("histDateFrom").value = ""; $("histDateTo").value = "";
  renderHistory();
});

function openEditSale(id) {
  const s = salesCache.find(x => x.id === id);
  if (!s) return;
  $("editSaleId").value = s.id;
  $("editSalePayment").value = s.payment;
  const wrap = $("editSaleItems");
  wrap.innerHTML = "";
  (s.items || []).forEach((it, idx) => {
    const row = document.createElement("div");
    row.className = "d-flex justify-content-between align-items-center bg-light p-2 rounded border";
    row.innerHTML = `<div class="small"><strong>${escapeHTML(it.name)}</strong><div class="text-muted">${money(it.price)}</div></div><input type="number" min="0" step="${it.grams ? "0.05" : "1"}" value="${it.qty}" data-idx="${idx}" class="form-control form-control-sm bg-white" style="width:86px;">`;
    wrap.appendChild(row);
  });
  editSaleModal.show();
}

$("saveEditSale").addEventListener("click", async () => {
  const id = $("editSaleId").value;
  const s = salesCache.find(x => x.id === id);
  if (!s) return;
  s.payment = $("editSalePayment").value;
  const items = [];
  $("editSaleItems").querySelectorAll("input[data-idx]").forEach(inp => {
    const it = s.items[Number(inp.dataset.idx)];
    const qty = Math.max(0, Number(inp.value) || 0);
    if (qty > 0) items.push({ ...it, qty });
  });
  s.items = items;
  s.total = items.reduce((a, it) => a + Math.round(Number(it.price) * Number(it.qty)), 0);
  await localSet("sales", salesCache);
  if (authReady) await set(ref(db, `sales/${s.id}`), s);
  await postSheet({ action: "upsertSale", sale: s });
  editSaleModal.hide(); renderHistory(); notify("Venta actualizada.");
});

async function deleteSale(id) {
  if (!confirm("¿Eliminar esta venta y devolver el stock?")) return;
  const s = salesCache.find(x => x.id === id);
  if (!s) return;
  (s.items || []).forEach(it => {
    if (it.ephemeral) return;
    const p = products.find(x => x.id === it.id);
    if (p) p.stock = Number(p.stock || 0) + Number(it.qty || 0);
  });
  salesCache = salesCache.filter(x => x.id !== id);
  await localSet("products", products.filter(p => !p.ephemeral)); await localSet("sales", salesCache);
  if (authReady) await remove(ref(db, `sales/${id}`));
  await postSheet({ action: "deleteSale", id });
  render(); notify("Venta eliminada.");
}

$("exportCsvBtn").addEventListener("click", () => {
  const rows = [["ID", "Fecha", "Pago", "Cliente", "Total", "Detalle"]];
  getFilteredSales().forEach(s => {
    const det = (s.items || []).map(i => i.grams ? `${i.name} (${i.grams}g)` : `${i.name} x${i.qty}`).join(" | ");
    rows.push([s.id, s.date, s.payment, `"${String(s.customer || "").replace(/"/g, '""')}"`, s.total, `"${det.replace(/"/g, '""')}"`]);
  });
  const blob = new Blob([rows.map(r => r.join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ventas-${isoDateLocal(Date.now())}.csv`;
  a.click();
});

/* Venta & Sync */
async function confirmSale() {
  if (confirmingSale || !cart.length) return notify("La boleta está vacía.");
  confirmingSale = true; $("sellButton").disabled = true;
  try {
    const items = cart.map(c => {
      const p = products.find(x => x.id === c.id);
      const unitPrice = c.customPrice !== undefined ? Number(c.customPrice) : Number(p.price);
      return {
        id: p.id, name: p.name, qty: Number(c.qty), grams: c.grams || 0,
        price: unitPrice, costNet: Number(p.costNet || 0), category: p.category || "Otros",
        ephemeral: Boolean(c.ephemeral || p.ephemeral)
      };
    });
    const sale = {
      id: createId(), date: new Date().toISOString(), payment: $("payment").value,
      customer: $("payment").value === "Por cobrar" ? $("saleCustomer").value.trim() : "",
      items, total: items.reduce((a, i) => a + Math.round(i.price * i.qty), 0), synced: false
    };
    items.forEach(i => {
      if (i.ephemeral) return;
      const p = products.find(x => x.id === i.id);
      if (p) p.stock = Math.max(0, Number(p.stock || 0) - Number(i.qty || 0));
    });
    salesCache.push(sale);
    await localSet("sales", salesCache); await localSet("products", products.filter(p => !p.ephemeral));
    cart = []; $("cashGiven").value = ""; $("saleCustomer").value = "";
    render(); notify("Venta guardada."); await syncPendingSales();
  } finally { confirmingSale = false; $("sellButton").disabled = false; }
}

async function syncPendingSales() {
  if (syncing || !authReady || !navigator.onLine || !cloudReady) return;
  syncing = true;
  try {
    for (const sale of salesCache.filter(s => !s.synced)) {
      const res = await runTransaction(ref(db), cur => {
        if (!cur || !cur.products) return cur;
        if (cur.sales?.[sale.id]) return cur;
        sale.items.forEach(i => {
          if (i.ephemeral) return;
          if (cur.products[i.id]) cur.products[i.id].stock = Math.max(0, Number(cur.products[i.id].stock || 0) - Number(i.qty || 0));
        });
        if (!cur.sales) cur.sales = {};
        cur.sales[sale.id] = { ...sale, synced: true };
        return cur;
      }, { applyLocally: false });
      if (res.committed) { sale.synced = true; await localSet("sales", salesCache); await postSheet({ action: "upsertSale", sale }); }
    }
  } finally { syncing = false; renderHistory(); }
}

/* Caja */
const getActiveCashSession = () => cashSessions.find(s => s.status === "open") || null;

function getSessionSalesTotals(session) {
  const openedAt = session.openedAt, closedAt = session.closedAt || new Date().toISOString();
  let cash = 0, other = 0, count = 0;
  salesCache.forEach(s => {
    const d = String(s.date || "");
    if (d >= openedAt && d <= closedAt) {
      const t = Number(s.total || 0); count++;
      if (String(s.payment).toLowerCase() === "efectivo") cash += t;
      else if (String(s.payment) !== "Por cobrar") other += t;
    }
  });
  const movs = session.movements || [];
  const movIn = movs.filter(m => m.type === "in").reduce((a, m) => a + Number(m.amount || 0), 0);
  const movOut = movs.filter(m => m.type === "out").reduce((a, m) => a + Number(m.amount || 0), 0);
  return { cash, other, movIn, movOut, expected: Number(session.openingAmount || 0) + cash + movIn - movOut, count };
}

function renderCashDiff() {
  const active = getActiveCashSession();
  if (!active) return;
  const { expected } = getSessionSalesTotals(active);
  const box = $("cashDiffBox"), out = $("cashDiff");
  if ($("closeCounted").value === "") { box.className = "alert alert-secondary py-2 px-3 small d-flex justify-content-between mb-3"; out.textContent = "$0"; return; }
  const diff = Number($("closeCounted").value) - expected;
  out.textContent = (diff > 0 ? "+" : "") + money(diff);
  box.className = `alert ${diff === 0 ? "alert-success" : diff < 0 ? "alert-danger" : "alert-info"} py-2 px-3 small d-flex justify-content-between mb-3`;
}

function renderCashBox() {
  const active = getActiveCashSession();
  const badge = $("cashStatusBadge");
  if (active) {
    const { cash, other, movIn, movOut, expected } = getSessionSalesTotals(active);
    badge.className = "badge text-bg-success"; badge.textContent = "Abierta";
    $("openCashBox").style.display = "none"; $("closeCashBox").style.display = "block"; $("cashMovementFormBox").style.display = "block";
    $("cashOpenedAt").textContent = new Date(active.openedAt).toLocaleString("es-CL");
    $("cashOpeningVal").textContent = money(active.openingAmount);
    $("cashSalesCash").textContent = money(cash);
    $("cashMovIn").textContent = "+" + money(movIn);
    $("cashMovOut").textContent = "−" + money(movOut);
    $("cashSalesOther").textContent = money(other);
    $("cashExpected").textContent = money(expected);

    const list = $("activeMovementsList");
    const movs = active.movements || [];
    list.innerHTML = movs.map(m => `
      <div class="d-flex justify-content-between align-items-center bg-light px-2 py-1 rounded border">
        <span class="text-truncate me-2"><strong class="${m.type === "in" ? "text-success" : "text-danger"}">${m.type === "in" ? "+" : "−"}${money(m.amount)}</strong> · ${escapeHTML(m.category)} ${m.note ? `(${escapeHTML(m.note)})` : ""}</span>
        <button type="button" class="btn btn-sm text-danger p-0" data-del-mov="${escapeHTML(m.id)}"><i class="bi bi-x-lg"></i></button>
      </div>
    `).join("");
    list.querySelectorAll("[data-del-mov]").forEach(btn => {
      btn.addEventListener("click", async () => {
        active.movements = (active.movements || []).filter(x => x.id !== btn.dataset.delMov);
        await localSet("cashSessions", cashSessions);
        if (authReady) await set(ref(db, `cashSessions/${active.id}`), active);
        renderCashBox(); renderFinance();
      });
    });
    renderCashDiff();
  } else {
    badge.className = "badge text-bg-secondary"; badge.textContent = "Cerrada";
    $("openCashBox").style.display = "block"; $("closeCashBox").style.display = "none"; $("cashMovementFormBox").style.display = "none";
  }

  const tbody = $("cashHistoryBody");
  tbody.innerHTML = "";
  const closed = cashSessions.filter(s => s.status === "closed").sort((a, b) => String(b.closedAt).localeCompare(String(a.closedAt)));
  if (!closed.length) { tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">Sin cierres registrados.</td></tr>`; return; }
  closed.forEach(s => {
    const diff = Number(s.difference || 0);
    const cls = diff === 0 ? "text-success" : diff < 0 ? "text-danger" : "text-indigo";
    tbody.innerHTML += `<tr><td>${new Date(s.openedAt).toLocaleString("es-CL")}</td><td>${new Date(s.closedAt).toLocaleString("es-CL")}</td><td>${money(s.openingAmount)}</td><td>${money(s.expectedCash)}</td><td>${money(s.countedCash)}</td><td class="fw-bold ${cls}">${(diff > 0 ? "+" : "") + money(diff)}</td></tr>`;
  });
}

$("addCashMovBtn")?.addEventListener("click", async () => {
  const active = getActiveCashSession();
  if (!active) return notify("Abre la caja primero.");
  const amount = Math.max(0, Number($("movAmount").value) || 0);
  if (!amount) return notify("Ingresa un monto válido.");
  const mov = { id: createId(), date: new Date().toISOString(), type: $("movType").value, category: $("movCategory").value, amount, note: $("movNote").value.trim() };
  active.movements = [...(active.movements || []), mov];
  await localSet("cashSessions", cashSessions);
  if (authReady) await set(ref(db, `cashSessions/${active.id}`), active);
  await postSheet({ action: "cashMovement", sessionId: active.id, movement: mov });
  $("movAmount").value = ""; $("movNote").value = "";
  renderCashBox(); renderFinance();
  notify(mov.type === "in" ? `Ingreso registrado: +${money(amount)}` : `Gasto registrado: −${money(amount)}`);
});

$("openCashBtn").addEventListener("click", async () => {
  if (getActiveCashSession()) return notify("Ya hay una caja abierta.");
  const openingAmount = Math.max(0, Number($("openAmount").value) || 0);
  const session = { id: createId(), status: "open", openedAt: new Date().toISOString(), openingAmount, openNote: $("openNote").value.trim(), movements: [] };
  cashSessions.push(session);
  await localSet("cashSessions", cashSessions);
  if (authReady) await set(ref(db, `cashSessions/${session.id}`), session);
  $("openAmount").value = ""; $("openNote").value = "";
  renderCashBox(); notify(`Caja abierta con ${money(openingAmount)}.`);
});

$("closeCounted").addEventListener("input", renderCashDiff);
$("closeCashBtn").addEventListener("click", async () => {
  const active = getActiveCashSession();
  if (!active) return;
  if ($("closeCounted").value === "") return notify("Ingresa el efectivo contado.");
  const { cash, other, movIn, movOut, expected, count } = getSessionSalesTotals(active);
  const countedCash = Math.max(0, Number($("closeCounted").value) || 0);
  Object.assign(active, { status: "closed", closedAt: new Date().toISOString(), cashSales: cash, otherSales: other, movIn, movOut, salesCount: count, expectedCash: expected, countedCash, difference: countedCash - expected, closeNote: $("closeNote").value.trim() });
  await localSet("cashSessions", cashSessions);
  if (authReady) await set(ref(db, `cashSessions/${active.id}`), active);
  $("closeCounted").value = ""; $("closeNote").value = "";
  renderCashBox(); notify("Caja cerrada correctamente.");
});

/* Escáner unificado (Carrito o Asignar código a producto) */
async function startScanner(mode = "cart", statusText = "Iniciando cámara...") {
  scanMode = mode;
  scanLocked = false;
  openModalOverReceipt(scannerModal);
  $("scannerStatus").textContent = statusText;
  if (html5Qr) {
    try { await html5Qr.stop(); } catch (_) {}
    html5Qr = null;
  }
  html5Qr = new Html5Qrcode("reader");
  try {
    await html5Qr.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 240, height: 120 } },
      async code => {
        if (scanLocked) return;
        scanLocked = true;
        const clean = String(code).trim();
        try { await html5Qr?.stop(); } catch (_) {}
        scannerModal.hide();

        if (scanMode === "product-code") {
          $("pId").value = clean;
          $("productForm").scrollIntoView({ behavior: "smooth", block: "center" });
          notify(`Código asignado: ${clean}. Presiona Guardar.`);
          return;
        }

        if (addToCart(clean)) {
          notify(`Agregado: ${clean}`);
        } else if (isMobileDevice()) {
          $("qcCode").value = clean;
          $("qcName").value = "";
          $("qcPrice").value = "";
          $("qcStock").value = "1";
          $("qcCostNet").value = "0";
          openModalOverReceipt(quickCreateProductModal);
        } else {
          document.querySelector('[data-bs-target="#tab-products"]').click();
          $("pId").value = clean;
          notify(`Código ${clean} nuevo.`);
        }
      }
    );
  } catch (_) {
    $("scannerStatus").textContent = "No se pudo abrir la cámara (requiere HTTPS).";
  }
}

$("receiptScanBtn")?.addEventListener("click", () => startScanner("cart"));
$("scanButton")?.addEventListener("click", () => startScanner("cart"));
$("pScanCodeBtn")?.addEventListener("click", () => startScanner("product-code", "Apunta al código de barras para asignarlo..."));

$("scannerModal").addEventListener("hidden.bs.modal", async () => {
  if (html5Qr) {
    try { await html5Qr.stop(); } catch (_) {}
    html5Qr = null;
  }
});

$("quickCreateProductForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("qcCode").value.trim() || "MAN-" + Date.now();
  const category = $("qcCategory").value;
  const costNet = Number($("qcCostNet").value) || 0;
  const product = {
    id, name: $("qcName").value.trim(), category,
    byWeight: category === "Carnes", unit: category === "Carnes" ? "kg" : "u",
    stock: Number($("qcStock").value) || 0, costNet, costGross: Math.round(costNet * 1.19),
    price: Number($("qcPrice").value) || 0, source: "Manual-POS"
  };
  const idx = products.findIndex(p => p.id === id);
  if (idx >= 0) products[idx] = { ...products[idx], ...product };
  else products.push(product);
  await localSet("products", products.filter(p => !p.ephemeral));
  if (authReady) await set(ref(db, `products/${id}`), product);
  await postSheet({ action: "upsertProduct", product });
  quickCreateProductModal.hide();
  renderProducts();
  addToCart(id);
  notify(`Creado y agregado: ${product.name}`);
});

/* Venta rápida por precio (Celular - encima de boleta) */
$("quickPriceBtn")?.addEventListener("click", () => {
  $("quickPriceInput").value = "";
  $("quickNameInput").value = "";
  $("quickCatInput").value = "Otros";
  openModalOverReceipt(quickSaleModal);
  setTimeout(() => $("quickPriceInput")?.focus(), 180);
});

$("quickSaleForm")?.addEventListener("submit", e => {
  e.preventDefault();
  const price = Math.max(0, Number($("quickPriceInput").value) || 0);
  if (!price) return notify("Ingresa un precio válido.");
  const name = ($("quickNameInput").value || "").trim() || "Venta rápida";
  const category = $("quickCatInput").value || "Otros";
  const tempId = "VR-" + Date.now();
  products.push({ id: tempId, name, category, stock: 999999, price, costNet: 0, source: "QuickSale", ephemeral: true });
  cart.push({ key: tempId, id: tempId, qty: 1, customPrice: price, ephemeral: true });
  quickSaleModal.hide();
  renderCart();
  notify(`Agregado: ${name} (${money(price)})`);
});

/* Formulario Producto (alta + edición con cambio de código) */
$("clearProductFormBtn")?.addEventListener("click", () => {
  editingProductOriginalId = null;
  $("productForm").reset();
  notify("Formulario limpio.");
});

$("productForm").addEventListener("submit", async e => {
  e.preventDefault();
  const prevId = editingProductOriginalId;
  const id = $("pId").value.trim() || prevId || ("MAN-" + Date.now());
  const costNet = Number($("pCostNet").value) || 0;
  const category = $("pCategory").value;
  const product = {
    id, name: $("pName").value.trim(), category,
    byWeight: category === "Carnes", unit: category === "Carnes" ? "kg" : "u",
    stock: Number($("pStock").value) || 0, costNet, costGross: Math.round(costNet * 1.19),
    price: Number($("pPrice").value) || 0, source: "Manual"
  };

  if (prevId && String(prevId) !== String(id)) {
    products = products.filter(p => String(p.id) !== String(prevId));
    if (authReady) await remove(ref(db, `products/${prevId}`));
  }

  const idx = products.findIndex(p => String(p.id) === String(id));
  if (idx >= 0) products[idx] = { ...products[idx], ...product };
  else products.push(product);

  editingProductOriginalId = null;
  await localSet("products", products.filter(p => !p.ephemeral));
  if (authReady) await set(ref(db, `products/${id}`), product);
  await postSheet({ action: "upsertProduct", product });
  e.target.reset(); render(); notify("Producto guardado en POS y Excel.");
});

/* Modal boleta móvil */
const receiptCol = $("receiptColumn");
const receiptCard = receiptCol?.querySelector(".receipt-panel");
$("openMobileReceiptBtn")?.addEventListener("click", e => {
  e.preventDefault();
  if (!receiptCard || !mobileReceiptModal) return;
  $("mobileReceiptBody").appendChild(receiptCard);
  mobileReceiptModal.show();
});
mobileReceiptModalEl?.addEventListener("hidden.bs.modal", () => {
  if (receiptCard && receiptCol) { receiptCol.querySelector(".card")?.remove(); receiptCol.appendChild(receiptCard); }
});

/* Eventos & Firebase */
function render() { renderProducts(); renderCart(); renderHistory(); }
document.querySelector('[data-bs-target="#tab-finance"]').addEventListener("shown.bs.tab", renderFinance);
document.querySelector('[data-bs-target="#tab-cash"]').addEventListener("shown.bs.tab", renderCashBox);
$("topOrderBy")?.addEventListener("change", renderTopProducts);
$("payment").addEventListener("change", updatePaymentUI);
$("cashGiven").addEventListener("input", updateCashChange);
document.querySelectorAll(".quick-cash").forEach(btn => btn.addEventListener("click", () => { $("cashGiven").value = btn.dataset.cash; updateCashChange(); }));
$("closeFamilyBtn")?.addEventListener("click", () => { selectedFamily = null; renderProducts(); });
$("search").addEventListener("input", renderProducts);
$("search").addEventListener("keydown", e => { if (e.key === "Enter" && addToCart($("search").value.trim())) $("search").value = ""; });
$("sellButton").addEventListener("click", confirmSale);
$("clearButton").addEventListener("click", () => { cart = []; $("cashGiven").value = ""; renderCart(); });
$("syncFromSheetBtn").addEventListener("click", syncProductsFromSheet);

async function startFirebase() {
  try {
    await signInAnonymously(auth); authReady = true;
    onValue(ref(db, "products"), async snap => {
      if (!snap.exists()) return;
      const ephemeral = products.filter(p => p.ephemeral);
      products = [...Object.entries(snap.val()).map(([id, p]) => ({ ...p, id })), ...ephemeral];
      await localSet("products", products.filter(p => !p.ephemeral)); cloudReady = true;
      $("connectionText").textContent = "Conectado"; $("connectionDot").style.background = "#10b981";
      render(); syncPendingSales();
    });
    onValue(ref(db, "sales"), async snap => {
      if (!snap.exists()) return;
      const remote = Object.values(snap.val()).map(s => ({ ...s, synced: true }));
      const map = new Map(remote.map(s => [s.id, s]));
      salesCache.forEach(s => { if (!s.synced || !map.has(s.id)) map.set(s.id, s); });
      salesCache = Array.from(map.values());
      await localSet("sales", salesCache); renderHistory();
    });
    onValue(ref(db, "cashSessions"), async snap => {
      if (!snap.exists()) return;
      cashSessions = Object.values(snap.val());
      await localSet("cashSessions", cashSessions); renderCashBox();
    });
  } catch (_) { $("connectionText").textContent = "Modo local"; $("connectionDot").style.background = "#f59e0b"; }
}

detectDeviceMode();
window.addEventListener("resize", detectDeviceMode);
updatePaymentUI();
products = (await localGet("products")) || [];
salesCache = (await localGet("sales")) || [];
cashSessions = (await localGet("cashSessions")) || [];
render();
startFirebase();
if (SHEETS_API_URL.startsWith("http")) syncProductsFromSheet();
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
