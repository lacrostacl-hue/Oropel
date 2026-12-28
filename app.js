import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getDatabase, ref, onValue, runTransaction, set, remove } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";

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
const FAMILIES = ["Carnes", "Alimentos", "Bebidas", "Aseo", "Golosinas", "Otros"];
const KBD_5X4 = ["1","2","3","4","5","Q","W","E","R","T","A","S","D","F","G","Z","X","C","V","B"];
const PAGE_SIZE = 20;

let products = [];
let salesCache = [];
let cashSessions = [];
let purchases = [];
let cart = [];
let selectedFamily = null;
let prodPage = 0;
let pendingWeightProduct = null;
let editingProductOriginalId = null;
let purchaseTargetId = null;
let cloudReady = false;
let authReady = false;
let syncing = false;
let confirmingSale = false;
let scanLocked = false;
let scanMode = "cart";
let html5Qr = null;
let chartCat = null, chartPay = null, chartByDay = null, chartByHour = null;

const $ = id => document.getElementById(id);
const money = v => "$" + Math.round(Number(v || 0)).toLocaleString("es-CL");
const escapeHTML = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[c]));
const createId = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + "-" + Math.random().toString(36).slice(2));
const isoDateLocal = d => new Date(d).toLocaleDateString("sv-SE");
const isMobileDevice = () => document.body.dataset.device === "celular";
const isWeightProduct = p => Boolean(p?.byWeight) || String(p?.unit || "").toLowerCase() === "kg" || ["carnes","carne","carnicería","carniceria"].includes(String(p?.category || "").toLowerCase());
const hasRealBarcode = p => { const id = String(p?.id || "").trim(); return Boolean(id) && !id.startsWith("MAN-") && !id.startsWith("VR-"); };

const normText = v => String(v ?? "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .trim();

const getProdName = p => String(p?.name ?? p?.nombre ?? p?.title ?? p?.description ?? "").trim();
const getProdCode = p => String(p?.id ?? p?.code ?? p?.barcode ?? "").trim();
const getProdCost = p => Number(p?.costNet ?? p?.cost ?? p?.costo ?? 0);
const getProdPrice = p => Number(p?.price ?? p?.precio ?? 0);

const getProductMargin = p => {
  const priceGross = getProdPrice(p);
  const costNet = getProdCost(p);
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
const bsToast = new bootstrap.Toast($("toast"), { delay: 2800 });

function notify(msg) { $("toastMsg").textContent = msg; bsToast.show(); }

function openModalOverReceipt(modalInstance) {
  modalInstance.show();
  requestAnimationFrame(() => {
    const backdrops = document.querySelectorAll(".modal-backdrop");
    if (backdrops.length) backdrops[backdrops.length - 1].style.zIndex = "1075";
  });
}

["quickSaleModal", "quickCreateProductModal", "scannerModal"].forEach(id => {
  $(id)?.addEventListener("hidden.bs.modal", () => {
    if (mobileReceiptModalEl?.classList.contains("show")) document.body.classList.add("modal-open");
  });
});

function detectDeviceMode() {
  const isMobileUA = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const mode = (isMobileUA || window.matchMedia("(max-width: 991.98px)").matches) ? "Celular" : "PC";
  document.body.dataset.device = mode.toLowerCase();
  if ($("deviceBadge")) $("deviceBadge").textContent = mode;
}

/* IndexedDB */
const localDBPromise = new Promise((resolve, reject) => {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME); };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const localGet = async key => { const d = await localDBPromise; return new Promise((res, rej) => { const r = d.transaction(STORE_NAME).objectStore(STORE_NAME).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); };
const localSet = async (key, val) => { const d = await localDBPromise; return new Promise((res, rej) => { const tx = d.transaction(STORE_NAME, "readwrite"); tx.objectStore(STORE_NAME).put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };

/* Google Sheets */
async function syncProductsFromSheet() {
  if (!SHEETS_API_URL.startsWith("http")) return;
  try {
    const data = await (await fetch(`${SHEETS_API_URL}?action=products`)).json();
    if (!data.ok || !Array.isArray(data.products)) return;
    products = data.products;
    await localSet("products", products);
    if (authReady) { const obj = {}; products.forEach(p => { obj[p.id] = p; }); await set(ref(db, "products"), obj); }
    render(); notify(`Excel sincronizado (${products.length}).`);
  } catch (_) {}
}
const postSheet = payload => SHEETS_API_URL.startsWith("http") ? fetch(SHEETS_API_URL, { method: "POST", body: JSON.stringify(payload) }).catch(() => {}) : Promise.resolve();

/* Grilla 5x4 Familias */
function getAllFamilies() {
  const extra = products.filter(p => !p.ephemeral).map(p => p.category || "Otros").filter(c => !FAMILIES.includes(c));
  return [...FAMILIES, ...new Set(extra)].slice(0, 20);
}

function renderFamilyTabs() {
  const bar = $("familyTabs");
  if (!bar) return;
  const allFamilies = getAllFamilies();
  bar.innerHTML = allFamilies.map((fam, idx) => {
    const count = products.filter(p => !p.ephemeral && (p.category || "Otros") === fam).length;
    const isActive = selectedFamily === fam;
    const keyLabel = KBD_5X4[idx] || "";
    return `
      <button type="button" class="family-card-btn ${isActive ? "active" : ""}" data-fam="${escapeHTML(fam)}">
        <span class="kbd-key">${keyLabel}</span>
        <div class="fw-bold small text-truncate pe-3">${escapeHTML(fam)}</div>
        <small class="text-muted">${count} ítems</small>
      </button>
    `;
  }).join("");

  bar.querySelectorAll("[data-fam]").forEach(btn => {
    btn.addEventListener("click", () => {
      const fam = btn.dataset.fam;
      selectedFamily = selectedFamily === fam ? null : fam;
      prodPage = 0;
      renderProducts();
    });
  });
}

function getFilteredProducts() {
  const q = normText($("search").value || "");
  return products.filter(p => {
    if (p.ephemeral) return false;
    const fam = p.category || "Otros";
    const matchFam = q ? true : fam === selectedFamily;
    const matchQ = !q || normText(getProdName(p)).includes(q) || normText(getProdCode(p)).includes(q) || normText(fam).includes(q);
    return matchFam && matchQ;
  });
}

function renderProducts() {
  renderFamilyTabs();
  renderCatalogEditor();
  renderLowStock();
  refreshPurchaseDatalist();
  const q = ($("search").value || "").trim();
  const drawer = $("familyDrawer");
  const wrap = $("products");
  $("productCount").textContent = products.filter(p => !p.ephemeral).length;

  const shouldShowDrawer = Boolean(q) || Boolean(selectedFamily);
  if (drawer) drawer.style.display = shouldShowDrawer ? "block" : "none";
  if (!shouldShowDrawer) { wrap.innerHTML = ""; return; }

  const filtered = getFilteredProducts();
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  prodPage = Math.min(Math.max(0, prodPage), totalPages - 1);
  const slice = filtered.slice(prodPage * PAGE_SIZE, (prodPage + 1) * PAGE_SIZE);

  if ($("activeFamilyTitle")) $("activeFamilyTitle").textContent = q ? `Buscar: "${q}"` : selectedFamily;
  if ($("activeFamilyCount")) $("activeFamilyCount").textContent = `${filtered.length}`;
  if ($("prodPageInfo")) $("prodPageInfo").textContent = `Pág ${prodPage + 1}/${totalPages}`;

  wrap.innerHTML = slice.length ? "" : `<p class="text-muted small mb-0">Sin productos.</p>`;
  slice.forEach((p, idx) => {
    const weightItem = isWeightProduct(p);
    const stockNum = Number(p.stock || 0);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "product-tile";
    btn.disabled = stockNum <= 0;
    btn.innerHTML = `
      <span class="kbd-key">${KBD_5X4[idx] || ""}</span>
      <div class="fw-semibold small text-truncate pe-3">${escapeHTML(getProdName(p))}</div>
      <div class="fw-bold text-accent small mt-1">${money(getProdPrice(p))}${weightItem ? "/kg" : ""}</div>
      <small class="text-muted">${weightItem ? `${stockNum.toFixed(2)}kg` : `${stockNum}u`}</small>
    `;
    btn.addEventListener("click", () => (weightItem ? openWeightModal(p) : addToCart(p.id)));
    wrap.appendChild(btn);
  });
}

$("prevProdPageBtn")?.addEventListener("click", () => { prodPage = Math.max(0, prodPage - 1); renderProducts(); });
$("nextProdPageBtn")?.addEventListener("click", () => { prodPage++; renderProducts(); });

/* Eliminar producto */
async function deleteProductCatalog(id) {
  const prod = products.find(p => String(p.id) === String(id));
  if (!prod) return;
  if (!confirm(`¿Eliminar "${getProdName(prod)}" (${prod.id})?`)) return;
  products = products.filter(p => String(p.id) !== String(id));
  cart = cart.filter(c => String(c.id) !== String(id));
  await localSet("products", products.filter(p => !p.ephemeral));
  if (authReady) await remove(ref(db, `products/${id}`));
  await postSheet({ action: "deleteProduct", id });
  render(); notify(`Eliminado: ${getProdName(prod)}`);
}

function renderCatalogEditor() {
  const wrap = $("catalogTableWrap");
  if (!wrap) return;
  const q = normText($("catalogSearch")?.value || "");
  const onlyMissing = Boolean($("onlyMissingBarcode")?.checked);
  const onlyOut = Boolean($("onlyOutOfStock")?.checked);

  const list = products.filter(p => !p.ephemeral).filter(p => {
    if (onlyMissing && hasRealBarcode(p)) return false;
    if (onlyOut && Number(p.stock || 0) > 0) return false;
    if (!q) return true;
    return normText(getProdName(p)).includes(q) || normText(getProdCode(p)).includes(q);
  }).slice(0, 120);

  if (!list.length) { wrap.innerHTML = `<p class="text-muted small mb-0">Sin coincidencias.</p>`; return; }
  wrap.innerHTML = `
    <table class="table table-hover align-middle mb-0 small">
      <thead><tr><th>Código</th><th>Producto</th><th>Familia</th><th class="text-end">Stock</th><th class="text-end">Costo</th><th class="text-end">Venta</th><th class="text-end">Margen</th><th class="text-end">Acciones</th></tr></thead>
      <tbody>
        ${list.map(p => {
          const stockNum = Number(p.stock || 0);
          const margin = getProductMargin(p);
          return `
            <tr>
              <td>${hasRealBarcode(p) ? `<code>${escapeHTML(p.id)}</code>` : '<span class="badge text-bg-warning text-dark">Sin código</span>'}</td>
              <td class="fw-semibold">${escapeHTML(getProdName(p))}</td>
              <td>${escapeHTML(p.category || "Otros")}</td>
              <td class="text-end">${stockNum <= 0 ? '<span class="badge text-bg-danger">0</span>' : stockNum}</td>
              <td class="text-end text-muted">${money(getProdCost(p))}</td>
              <td class="text-end fw-bold text-accent">${money(getProdPrice(p))}</td>
              <td class="text-end">${money(margin.amount)} (${margin.pct}%)</td>
              <td class="text-end text-nowrap">
                <button type="button" class="btn btn-xs btn-outline-primary" data-scan-prod="${escapeHTML(p.id)}"><i class="bi bi-upc-scan"></i></button>
                <button type="button" class="btn btn-xs btn-outline-dark" data-edit-prod="${escapeHTML(p.id)}"><i class="bi bi-pencil"></i></button>
                <button type="button" class="btn btn-xs btn-outline-danger" data-del-prod="${escapeHTML(p.id)}"><i class="bi bi-trash"></i></button>
              </td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;
  wrap.querySelectorAll("[data-edit-prod]").forEach(btn => btn.addEventListener("click", () => {
    const p = products.find(x => String(x.id) === String(btn.dataset.editProd));
    if (!p) return;
    editingProductOriginalId = p.id;
    $("pId").value = hasRealBarcode(p) ? p.id : "";
    $("pName").value = getProdName(p);
    $("pCategory").value = FAMILIES.includes(p.category) ? p.category : "Otros";
    $("pStock").value = Number(p.stock || 0);
    $("pCostNet").value = getProdCost(p);
    $("pPrice").value = getProdPrice(p);
  }));
  wrap.querySelectorAll("[data-scan-prod]").forEach(btn => btn.addEventListener("click", () => {
    editingProductOriginalId = btn.dataset.scanProd;
    startScanner("product-code", "Pistolea el código...");
  }));
  wrap.querySelectorAll("[data-del-prod]").forEach(btn => btn.addEventListener("click", () => deleteProductCatalog(btn.dataset.delProd)));
}

$("catalogSearch")?.addEventListener("input", renderCatalogEditor);
$("onlyMissingBarcode")?.addEventListener("change", renderCatalogEditor);
$("onlyOutOfStock")?.addEventListener("change", renderCatalogEditor);

function renderLowStock() {
  const wrap = $("lowStockList");
  if (!wrap) return;
  const low = products.filter(p => !p.ephemeral && Number(p.stock || 0) <= 2);
  wrap.innerHTML = low.length ? `<div class="d-flex flex-wrap gap-1">${low.map(p => `<span class="badge text-bg-warning text-dark">${escapeHTML(getProdName(p))} (${Number(p.stock || 0)})</span>`).join("")}</div>` : `<small class="text-muted">Sin stock crítico.</small>`;
}

$("copyRestockBtn")?.addEventListener("click", () => {
  const low = products.filter(p => !p.ephemeral && Number(p.stock || 0) <= 2);
  navigator.clipboard?.writeText(low.map(p => `• ${getProdName(p)} (${p.stock})`).join("\n")).then(() => notify("Copiado."));
});

/* Módulo de Compras */
function refreshPurchaseDatalist() {
  const dl = $("purchaseProductList");
  if (!dl) return;
  const real = products.filter(p => !p.ephemeral);
  dl.innerHTML = real
    .slice(0, 400)
    .map(p => `<option value="${escapeHTML(getProdName(p))}">${escapeHTML(getProdCode(p))} · Stock ${Number(p.stock || 0)}</option>`)
    .join("");
}

function fillPurchaseFormFromProduct(existing) {
  const code = getProdCode(existing);
  const name = getProdName(existing);
  const cat = existing.category || existing.categoria || "Otros";

  purchaseTargetId = code;
  $("purchaseModeBadge").className = "badge text-bg-success";
  $("purchaseModeBadge").textContent = "Existe (Editar / Sumar)";
  $("purBarcode").value = code;
  $("purName").value = name;
  $("purCategory").value = FAMILIES.includes(cat) ? cat : "Otros";
  $("purCurrentStock").value = Number(existing.stock || 0);
  $("purStockMode").value = "add";
  $("purQty").value = "1";
  $("purCostNet").value = getProdCost(existing);
  $("purPrice").value = getProdPrice(existing);
  if ($("purchaseMatches")) $("purchaseMatches").innerHTML = "";
  updatePurchaseTotal();
}

function updatePurchaseTotal() {
  const mode = $("purStockMode")?.value || "add";
  const qty = Math.max(0, Number($("purQty")?.value) || 0);
  const cost = Math.max(0, Number($("purCostNet")?.value) || 0);
  const baseForCost = mode === "set" ? Math.max(0, Number($("purCurrentStock")?.value) || 0) : qty;
  if ($("purTotalCost")) $("purTotalCost").textContent = money(baseForCost * cost);
}

function lookupPurchaseProduct(query, { fromNameField = false } = {}) {
  const raw = String(query || "").trim();
  const q = normText(raw);
  const badge = $("purchaseModeBadge");
  const matchesWrap = $("purchaseMatches");

  if (!q) {
    purchaseTargetId = null;
    if (matchesWrap) matchesWrap.innerHTML = "";
    if (badge) {
      badge.className = "badge text-bg-secondary";
      badge.textContent = "Esperando código";
    }
    return;
  }

  const real = products.filter(p => !p.ephemeral);

  const exact = real.find(p =>
    normText(getProdCode(p)) === q ||
    normText(getProdName(p)) === q
  );
  if (exact) {
    fillPurchaseFormFromProduct(exact);
    notify(`Cargado: ${getProdName(exact)} (Stock: ${Number(exact.stock || 0)})`);
    return;
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const partial = real
    .filter(p => {
      const hay = `${normText(getProdCode(p))} ${normText(getProdName(p))} ${normText(p.category || "")}`;
      return tokens.every(t => hay.includes(t));
    })
    .slice(0, 8);

  if (matchesWrap) {
    matchesWrap.innerHTML = partial.map(p => {
      const code = getProdCode(p);
      const name = getProdName(p);
      return `<button type="button" class="btn btn-xs btn-outline-dark" data-pick-pur="${escapeHTML(code)}">${escapeHTML(name)} <span class="text-muted">(${Number(p.stock || 0)})</span></button>`;
    }).join("");

    matchesWrap.querySelectorAll("[data-pick-pur]").forEach(btn => {
      btn.addEventListener("click", () => {
        const found = real.find(x => getProdCode(x) === String(btn.dataset.pickPur));
        if (found) fillPurchaseFormFromProduct(found);
      });
    });
  }

  purchaseTargetId = null;
  if (badge) {
    badge.className = "badge text-bg-warning text-dark";
    badge.textContent = partial.length ? `${partial.length} coincidencias` : "Nuevo (Se creará)";
  }

  if (!fromNameField && !$("purName").value.trim() && !/^\d{5,}$/.test(raw)) {
    $("purName").value = raw;
  }
  updatePurchaseTotal();
}

function renderPurchases() {
  refreshPurchaseDatalist();
  const tbody = $("purchasesHistoryBody");
  if (!tbody) return;
  if ($("purchasesCountBadge")) $("purchasesCountBadge").textContent = purchases.length;
  const list = [...purchases].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!list.length) { tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">Sin compras.</td></tr>`; return; }
  tbody.innerHTML = list.map(p => `<tr><td>${new Date(p.date).toLocaleString("es-CL")}</td><td><strong>${escapeHTML(p.name)}</strong> <small><code>${escapeHTML(p.productId)}</code></small></td><td class="text-end text-success fw-bold">${p.mode === "set" ? `=${p.qty}` : `+${p.qty}`}</td><td class="text-end">${money(p.totalCostNet)}</td><td>${escapeHTML(p.supplier || "-")}</td></tr>`).join("");
}

$("purScanBtn")?.addEventListener("click", () => startScanner("purchase", "Pistolea el código de compra..."));
$("purBarcode")?.addEventListener("input", () => lookupPurchaseProduct($("purBarcode").value, { fromNameField: false }));
$("purBarcode")?.addEventListener("change", () => lookupPurchaseProduct($("purBarcode").value, { fromNameField: false }));
$("purName")?.addEventListener("input", () => {
  if (!purchaseTargetId) lookupPurchaseProduct($("purName").value, { fromNameField: true });
});
$("purStockMode")?.addEventListener("change", updatePurchaseTotal);
$("purCurrentStock")?.addEventListener("input", updatePurchaseTotal);
$("purQty")?.addEventListener("input", updatePurchaseTotal);
$("purCostNet")?.addEventListener("input", updatePurchaseTotal);
$("purClearBtn")?.addEventListener("click", () => {
  purchaseTargetId = null;
  $("purchaseForm").reset();
  $("purBarcode").value = "";
  $("purCurrentStock").value = "0";
  $("purStockMode").value = "add";
  if ($("purchaseMatches")) $("purchaseMatches").innerHTML = "";
  $("purchaseModeBadge").className = "badge text-bg-secondary";
  $("purchaseModeBadge").textContent = "Esperando código";
  updatePurchaseTotal();
});

$("purchaseForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const rawCode = $("purBarcode").value.trim();
  const name = $("purName").value.trim();
  const category = $("purCategory").value;
  const mode = $("purStockMode")?.value || "add";
  const editedCurrentStock = Math.max(0, Number($("purCurrentStock")?.value) || 0);
  const qty = Math.max(0, Number($("purQty").value) || 0);
  const costNet = Math.max(0, Number($("purCostNet").value) || 0);
  const price = Math.max(0, Number($("purPrice").value) || 0);
  if (!name || price <= 0) return notify("Completa nombre y precio de venta.");

  const idx = products.findIndex(p => !p.ephemeral && (
    (purchaseTargetId && getProdCode(p) === String(purchaseTargetId)) ||
    (rawCode && normText(getProdCode(p)) === normText(rawCode)) ||
    normText(getProdName(p)) === normText(name)
  ));

  const id = idx >= 0
    ? getProdCode(products[idx])
    : (/^\d{4,}$/.test(rawCode) ? rawCode : "MAN-" + Date.now());

  const finalStock = idx >= 0
    ? (mode === "set" ? editedCurrentStock : editedCurrentStock + qty)
    : (qty || editedCurrentStock);

  const product = idx >= 0
    ? { ...products[idx], id, name, category, stock: finalStock, costNet, costGross: Math.round(costNet * 1.19), price }
    : { id, name, category, byWeight: category === "Carnes", unit: category === "Carnes" ? "kg" : "u", stock: finalStock, costNet, costGross: Math.round(costNet * 1.19), price, source: "Compra" };

  if (idx >= 0) products[idx] = product; else products.push(product);

  const purchase = {
    id: createId(),
    date: new Date().toISOString(),
    productId: id,
    name,
    category,
    mode,
    qty: mode === "set" ? finalStock : qty,
    stockAfter: finalStock,
    costNet,
    totalCostNet: Math.round((mode === "set" ? 0 : qty) * costNet),
    price,
    supplier: $("purSupplier").value.trim(),
    payment: $("purPayment").value
  };

  purchases.push(purchase);
  await localSet("products", products.filter(p => !p.ephemeral));
  await localSet("purchases", purchases);
  if (authReady) {
    await set(ref(db, `products/${id}`), product);
    await set(ref(db, `purchases/${purchase.id}`), purchase);
  }
  await postSheet({ action: "upsertProduct", product });
  await postSheet({ action: "addPurchase", purchase });

  $("purClearBtn").click();
  render();
  renderPurchases();
  notify(`Listo: ${name} · Stock actual: ${finalStock}`);
});

/* Venta por gramos & Carrito */
function openWeightModal(p) { pendingWeightProduct = p; $("wProductName").textContent = getProdName(p); $("wPricePerKg").textContent = money(getProdPrice(p)); $("wStockKg").textContent = `${Number(p.stock || 0).toFixed(2)} kg`; $("wGrams").value = "500"; syncWeightFromGrams(); weightModal.show(); }
function syncWeightFromGrams() { if (!pendingWeightProduct) return; const g = Math.max(0, Number($("wGrams").value) || 0); const total = Math.round((g / 1000) * getProdPrice(pendingWeightProduct)); $("wMoney").value = total || ""; $("wCalculatedTotal").textContent = money(total); }
function syncWeightFromMoney() { if (!pendingWeightProduct) return; const amt = Math.max(0, Number($("wMoney").value) || 0); const pricePerKg = getProdPrice(pendingWeightProduct); $("wGrams").value = pricePerKg > 0 ? Math.round((amt / pricePerKg) * 1000) : 0; $("wCalculatedTotal").textContent = money(amt); }
$("wGrams")?.addEventListener("input", syncWeightFromGrams);
$("wMoney")?.addEventListener("input", syncWeightFromMoney);
document.querySelectorAll(".quick-grams").forEach(btn => btn.addEventListener("click", () => { $("wGrams").value = btn.dataset.g; syncWeightFromGrams(); }));
$("confirmWeightBtn")?.addEventListener("click", () => {
  if (!pendingWeightProduct) return;
  const grams = Math.max(0, Number($("wGrams").value) || 0); const kg = grams / 1000;
  if (kg <= 0) return;
  const totalPrice = Math.round(kg * getProdPrice(pendingWeightProduct));
  cart.push({ key: createId(), id: pendingWeightProduct.id, qty: kg, grams, isWeight: true, customPrice: totalPrice / kg });
  weightModal.hide(); pendingWeightProduct = null; renderCart();
});

function getCartTotal() { return cart.reduce((sum, it) => { const p = products.find(x => x.id === it.id); if (!p) return sum; return sum + Math.round((it.customPrice !== undefined ? Number(it.customPrice) : getProdPrice(p)) * Number(it.qty || 0)); }, 0); }
function updatePaymentUI() { const pay = $("payment").value; $("cashChangeBox").style.display = pay === "Efectivo" ? "block" : "none"; $("saleCustomerBox").style.display = pay === "Por cobrar" ? "block" : "none"; updateCashChange(); }
function updateCashChange() { const total = getCartTotal(); const given = Number($("cashGiven").value) || 0; if (!given) { $("cashChangeOut").textContent = "$0"; return; } const diff = given - total; $("cashChangeOut").textContent = diff >= 0 ? money(diff) : `Faltan ${money(Math.abs(diff))}`; }

function renderCart() {
  const wrap = $("cartItems");
  if (!cart.length) { wrap.innerHTML = `<p class="text-muted text-center py-3 mb-0 small">Agrega o pistolea productos.</p>`; $("cartTotal").textContent = "$0"; $("cartNet").textContent = "$0"; $("cartIva").textContent = "$0"; $("receiptCount").textContent = "0 ítems"; updateCashChange(); return; }
  wrap.innerHTML = ""; let total = 0;
  cart.forEach(it => {
    const p = products.find(x => x.id === it.id); if (!p) return;
    const key = it.key || it.id;
    const unitPrice = it.customPrice !== undefined ? Number(it.customPrice) : getProdPrice(p);
    const lineTotal = Math.round(unitPrice * Number(it.qty || 0)); total += lineTotal;
    const row = document.createElement("div");
    row.className = "d-flex justify-content-between align-items-center py-1 border-bottom gap-1 small";
    row.innerHTML = `<div class="text-truncate flex-grow-1"><strong>${escapeHTML(getProdName(p))}</strong> <span class="text-muted">${it.isWeight ? `${it.grams}g` : `×${it.qty}`} · ${money(lineTotal)}</span></div><button type="button" class="btn btn-xs btn-outline-danger" data-rm="${escapeHTML(key)}"><i class="bi bi-trash"></i></button>`;
    row.querySelector("[data-rm]").addEventListener("click", () => { cart = cart.filter(x => (x.key || x.id) !== key); renderCart(); });
    wrap.appendChild(row);
  });
  const iva = Math.round(total * 19 / 119);
  $("cartTotal").textContent = money(total); $("cartNet").textContent = money(total - iva); $("cartIva").textContent = money(iva);
  $("receiptCount").textContent = `${cart.length} ítems`;
  $("mobileBarItems").textContent = `${cart.length} ítems`; $("mobileBarTotal").textContent = money(total);
  updateCashChange();
}

function addToCart(id) {
  const p = products.find(x => String(x.id) === String(id)); if (!p) return false;
  if (isWeightProduct(p)) { openWeightModal(p); return true; }
  const ex = cart.find(x => x.id === p.id && !x.isWeight);
  if (!p.ephemeral && (ex ? ex.qty : 0) >= Number(p.stock || 0)) { notify("Sin stock."); return false; }
  if (ex) ex.qty++; else cart.push({ key: p.id, id: p.id, qty: 1 });
  renderCart(); return true;
}

/* Impresión & Venta */
function printReceiptData(sale) {
  const total = Number(sale.total || 0); const iva = Math.round(total * 19 / 119);
  $("printTicket").innerHTML = `<strong>CAJA POS</strong><br>${(sale.items || []).map(i => `${escapeHTML(i.name)} x${i.qty} ${money(i.price * i.qty)}`).join("<br>")}<hr>Neto ${money(total - iva)} · IVA ${money(iva)} · TOTAL ${money(total)}`;
  window.print();
}
$("printCurrentBtn")?.addEventListener("click", () => { if (!cart.length) return; printReceiptData({ items: cart.map(c => { const p = products.find(x => x.id === c.id); return { name: getProdName(p), qty: c.qty, price: c.customPrice ?? getProdPrice(p) }; }), total: getCartTotal() }); });

async function confirmSale() {
  if (confirmingSale || !cart.length) return;
  confirmingSale = true; $("sellButton").disabled = true;
  try {
    const items = cart.map(c => { const p = products.find(x => x.id === c.id); const unitPrice = c.customPrice !== undefined ? Number(c.customPrice) : getProdPrice(p); return { id: p.id, name: getProdName(p), qty: Number(c.qty), grams: c.grams || 0, price: unitPrice, costNet: getProdCost(p), category: p.category || "Otros", ephemeral: Boolean(c.ephemeral || p.ephemeral) }; });
    const sale = { id: createId(), date: new Date().toISOString(), payment: $("payment").value, customer: $("payment").value === "Por cobrar" ? $("saleCustomer").value.trim() : "", items, total: items.reduce((a, i) => a + Math.round(i.price * i.qty), 0), synced: false };
    items.forEach(i => { if (!i.ephemeral) { const p = products.find(x => x.id === i.id); if (p) p.stock = Math.max(0, Number(p.stock || 0) - Number(i.qty || 0)); } });
    salesCache.push(sale);
    await localSet("sales", salesCache); await localSet("products", products.filter(p => !p.ephemeral));
    cart = []; $("cashGiven").value = ""; render(); notify("Venta guardada."); await syncPendingSales();
  } finally { confirmingSale = false; $("sellButton").disabled = false; }
}

async function syncPendingSales() {
  if (syncing || !authReady || !navigator.onLine || !cloudReady) return;
  syncing = true;
  try {
    for (const sale of salesCache.filter(s => !s.synced)) {
      const res = await runTransaction(ref(db), cur => { if (!cur || !cur.products || cur.sales?.[sale.id]) return cur; sale.items.forEach(i => { if (!i.ephemeral && cur.products[i.id]) cur.products[i.id].stock = Math.max(0, Number(cur.products[i.id].stock || 0) - Number(i.qty || 0)); }); cur.sales = cur.sales || {}; cur.sales[sale.id] = { ...sale, synced: true }; return cur; }, { applyLocally: false });
      if (res.committed) { sale.synced = true; await localSet("sales", salesCache); await postSheet({ action: "upsertSale", sale }); }
    }
  } finally { syncing = false; renderHistory(); }
}

/* Finanzas, Top Productos, Historial & Caja */
function computeMetrics() {
  const today = isoDateLocal(Date.now());
  const todaySales = salesCache.filter(s => isoDateLocal(s.date || "") === today);
  const todayTotal = todaySales.reduce((a, s) => a + Number(s.total || 0), 0);
  let salesGross = 0, costNet = 0; const byCat = {}, byPay = {}, byDay = {}; const byHour = Array.from({ length: 24 }, () => 0);
  salesCache.forEach(s => { const t = Number(s.total || 0); salesGross += t; byPay[s.payment || "Otro"] = (byPay[s.payment || "Otro"] || 0) + t; const dt = new Date(s.date || ""); if (!Number.isNaN(dt.getTime())) { byDay[isoDateLocal(dt).slice(5)] = (byDay[isoDateLocal(dt).slice(5)] || 0) + t; byHour[dt.getHours()] += t; } (s.items || []).forEach(it => { const prod = products.find(p => String(p.id) === String(it.id)); costNet += Number(it.costNet ?? (prod ? getProdCost(prod) : 0)) * Number(it.qty || 0); const cat = it.category || prod?.category || "Otros"; byCat[cat] = (byCat[cat] || 0) + Number(it.price || 0) * Number(it.qty || 0); }); });
  let totalExpenses = 0, expServices = 0, expFuel = 0;
  cashSessions.forEach(s => (s.movements || []).forEach(m => { if (m.type === "out") { totalExpenses += Number(m.amount || 0); if (m.category === "Servicios") expServices += Number(m.amount || 0); if (m.category === "Petroleo") expFuel += Number(m.amount || 0); } }));
  const ivaSale = Math.round(salesGross * 19 / 119); const ivaBuy = Math.round(costNet * 0.19); const f29 = ivaSale - ivaBuy;
  const grossProfit = (salesGross - ivaSale) - costNet; const profit = grossProfit - totalExpenses; const base = Math.max(0, grossProfit);
  return { todaySales, todayTotal, salesGross, costNet, ivaSale, f29, profit, totalExpenses, dist60: Math.max(0, base * 0.60 - (totalExpenses - expServices - expFuel)), dist20a: Math.max(0, base * 0.20 - expServices), dist20b: Math.max(0, base * 0.20 - expFuel), byCat, byPay, byDay, byHour };
}

function renderTopProducts() {
  const tbody = $("topProductsBody");
  if (!tbody) return;

  const stats = new Map();
  salesCache.forEach(sale => {
    (sale.items || []).forEach(it => {
      const id = String(it.id || it.name || "");
      const prod = products.find(p => String(p.id) === id);
      const qty = Number(it.qty || 0);
      const price = Number(it.price || 0);
      const costNet = Number(it.costNet ?? (prod ? getProdCost(prod) : 0));
      const revenue = price * qty;
      const netRev = revenue - Math.round(revenue * 19 / 119);
      const profit = netRev - (costNet * qty);
      const isWeight = Boolean(it.grams) || (prod ? isWeightProduct(prod) : false);

      const prev = stats.get(id) || {
        id,
        name: it.name || (prod ? getProdName(prod) : id),
        qty: 0,
        revenue: 0,
        profit: 0,
        isWeight
      };
      prev.qty += qty;
      prev.revenue += revenue;
      prev.profit += profit;
      stats.set(id, prev);
    });
  });

  const orderBy = $("topOrderBy")?.value || "profit";
  const rows = Array.from(stats.values())
    .sort((a, b) => (b[orderBy] - a[orderBy]) || (b.qty - a.qty))
    .slice(0, 10);

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">Aún no hay ventas registradas.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((r, i) => {
    const prod = products.find(p => String(p.id) === r.id);
    const stock = Number(prod?.stock ?? 0);
    const badge = stock <= 0 ? "text-bg-danger" : stock <= 2 ? "text-bg-warning text-dark" : "text-bg-success";
    return `
      <tr>
        <td class="text-muted">${i + 1}</td>
        <td class="fw-semibold">${escapeHTML(r.name)}</td>
        <td class="text-end">${r.isWeight ? `${r.qty.toFixed(2)} kg` : r.qty}</td>
        <td class="text-end">${money(r.revenue)}</td>
        <td class="text-end fw-bold ${r.profit >= 0 ? "text-accent" : "text-danger"}">${money(r.profit)}</td>
        <td class="text-end">${prod?.ephemeral ? '<span class="badge text-bg-light border">Rápida</span>' : `<span class="badge ${badge}">${r.isWeight ? `${stock.toFixed(2)} kg` : `${stock} u.`}</span>`}</td>
      </tr>
    `;
  }).join("");
}

function renderFinance() {
  const m = computeMetrics();
  $("todayTotal").textContent = money(m.todayTotal); $("todayCount").textContent = m.todaySales.length; $("widgetProfit60").textContent = money(m.dist60);
  $("finSalesGross").textContent = money(m.salesGross); $("finIvaSale").textContent = money(m.ivaSale); $("finCostNet").textContent = money(m.costNet);
  $("finExpenses").textContent = money(m.totalExpenses); $("finF29").textContent = money(m.f29); $("finProfit").textContent = money(m.profit);
  $("dist60").textContent = money(m.dist60); $("dist20a").textContent = money(m.dist20a); $("dist20b").textContent = money(m.dist20b);
  renderTopProducts();
  if (typeof Chart === "undefined") return;
  chartCat?.destroy(); chartPay?.destroy(); chartByDay?.destroy(); chartByHour?.destroy();
  const baseOpts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } };
  chartCat = new Chart($("chartCategory"), { type: "doughnut", data: { labels: Object.keys(m.byCat), datasets: [{ data: Object.values(m.byCat), backgroundColor: ["#f43f5e","#10b981","#4f46e5","#f59e0b","#8b5cf6"] }] }, options: { ...baseOpts, cutout: "62%" } });
  chartPay = new Chart($("chartPayment"), { type: "bar", data: { labels: Object.keys(m.byPay), datasets: [{ data: Object.values(m.byPay), backgroundColor: "#10b981" }] }, options: baseOpts });
  const days = Object.entries(m.byDay).sort((a, b) => a[0].localeCompare(b[0])).slice(-7);
  chartByDay = new Chart($("chartByDay"), { type: "line", data: { labels: days.map(e => e[0]), datasets: [{ data: days.map(e => e[1]), borderColor: "#4f46e5", fill: true }] }, options: baseOpts });
  chartByHour = new Chart($("chartByHour"), { type: "bar", data: { labels: m.byHour.map((_, h) => `${h}h`), datasets: [{ data: m.byHour, backgroundColor: "#f59e0b" }] }, options: baseOpts });
}

function renderHistory() {
  const tbody = $("salesHistory"); if (!tbody) return;
  const list = [...salesCache].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  tbody.innerHTML = list.map(s => `<tr><td>${new Date(s.date).toLocaleString("es-CL")}</td><td>${escapeHTML((s.items || []).map(i => `${i.name} x${i.qty}`).join(", "))}</td><td>${escapeHTML(s.payment)}</td><td class="fw-bold text-accent">${money(s.total)}</td><td>${s.synced ? "OK" : "Pend."}</td><td><button class="btn btn-xs btn-outline-danger" data-del="${escapeHTML(s.id)}"><i class="bi bi-trash"></i></button></td></tr>`).join("");
  tbody.querySelectorAll("[data-del]").forEach(btn => btn.addEventListener("click", async () => { salesCache = salesCache.filter(x => x.id !== btn.dataset.del); await localSet("sales", salesCache); if (authReady) await remove(ref(db, `sales/${btn.dataset.del}`)); renderHistory(); renderFinance(); }));
  renderFinance();
}

const getActiveCashSession = () => cashSessions.find(s => s.status === "open") || null;
function renderCashBox() {
  const active = getActiveCashSession();
  $("cashStatusBadge").textContent = active ? "Abierta" : "Cerrada";
  $("openCashBox").style.display = active ? "none" : "block";
  $("closeCashBox").style.display = active ? "block" : "none";
  $("cashMovementFormBox").style.display = active ? "block" : "none";
}
$("openCashBtn")?.addEventListener("click", async () => { const s = { id: createId(), status: "open", openedAt: new Date().toISOString(), openingAmount: Number($("openAmount").value) || 0, movements: [] }; cashSessions.push(s); await localSet("cashSessions", cashSessions); if (authReady) await set(ref(db, `cashSessions/${s.id}`), s); renderCashBox(); });
$("closeCashBtn")?.addEventListener("click", async () => { const a = getActiveCashSession(); if (!a) return; Object.assign(a, { status: "closed", closedAt: new Date().toISOString(), countedCash: Number($("closeCounted").value) || 0, difference: 0 }); await localSet("cashSessions", cashSessions); if (authReady) await set(ref(db, `cashSessions/${a.id}`), a); renderCashBox(); });

/* Escáner unificado */
async function startScanner(mode = "cart", statusText = "Iniciando cámara...") {
  scanMode = mode; scanLocked = false; openModalOverReceipt(scannerModal); $("scannerStatus").textContent = statusText;
  if (html5Qr) { try { await html5Qr.stop(); } catch (_) {} html5Qr = null; }
  html5Qr = new Html5Qrcode("reader");
  try {
    await html5Qr.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 240, height: 120 } }, async code => {
      if (scanLocked) return; scanLocked = true;
      const clean = String(code).trim();
      try { await html5Qr?.stop(); } catch (_) {} scannerModal.hide();
      if (scanMode === "product-code") { $("pId").value = clean; notify(`Código asignado: ${clean}`); return; }
      if (scanMode === "purchase") { $("purBarcode").value = clean; lookupPurchaseProduct(clean, { fromNameField: false }); return; }
      if (addToCart(clean)) notify(`Agregado: ${clean}`);
      else if (isMobileDevice()) { $("qcCode").value = clean; openModalOverReceipt(quickCreateProductModal); }
      else { document.querySelector('[data-bs-target="#tab-products"]').click(); $("pId").value = clean; }
    });
  } catch (_) { $("scannerStatus").textContent = "Error de cámara (requiere HTTPS)."; }
}
$("receiptScanBtn")?.addEventListener("click", () => startScanner("cart"));
$("scanButton")?.addEventListener("click", () => startScanner("cart"));
$("pScanCodeBtn")?.addEventListener("click", () => startScanner("product-code"));
$("scannerModal").addEventListener("hidden.bs.modal", async () => { if (html5Qr) { try { await html5Qr.stop(); } catch (_) {} html5Qr = null; } });

/* Venta rápida & Alta producto */
$("quickPriceBtn")?.addEventListener("click", () => openModalOverReceipt(quickSaleModal));
$("quickSaleForm")?.addEventListener("submit", e => { e.preventDefault(); const price = Number($("quickPriceInput").value) || 0; if (!price) return; const id = "VR-" + Date.now(); products.push({ id, name: $("quickNameInput").value.trim() || "Venta rápida", category: $("quickCatInput").value, stock: 999999, price, ephemeral: true }); cart.push({ key: id, id, qty: 1, customPrice: price, ephemeral: true }); quickSaleModal.hide(); renderCart(); });
$("productForm")?.addEventListener("submit", async e => { e.preventDefault(); const id = $("pId").value.trim() || editingProductOriginalId || ("MAN-" + Date.now()); const costNet = Number($("pCostNet").value) || 0; const product = { id, name: $("pName").value.trim(), category: $("pCategory").value, stock: Number($("pStock").value) || 0, costNet, price: Number($("pPrice").value) || 0 }; const idx = products.findIndex(p => String(p.id) === String(id)); if (idx >= 0) products[idx] = { ...products[idx], ...product }; else products.push(product); editingProductOriginalId = null; await localSet("products", products.filter(p => !p.ephemeral)); if (authReady) await set(ref(db, `products/${id}`), product); await postSheet({ action: "upsertProduct", product }); e.target.reset(); render(); notify("Guardado."); });

/* TECLADO 5x4 (12345 / QWERT / ASDFG / ZXCVB) */
document.addEventListener("keydown", e => {
  const tag = document.activeElement?.tagName;
  const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

  if (e.key === "F2") { e.preventDefault(); $("search")?.focus(); return; }
  if (e.key === "Escape") {
    if (selectedFamily) { selectedFamily = null; renderProducts(); }
    return;
  }
  if (typing) return;

  if (e.key === "Enter") { e.preventDefault(); confirmSale(); return; }

  const k = e.key.toUpperCase();
  const slot = KBD_5X4.indexOf(k);
  if (slot === -1) return;

  const posTabActive = document.querySelector("#tab-pos")?.classList.contains("active");
  if (!posTabActive) return;

  e.preventDefault();
  const drawerVisible = $("familyDrawer")?.style.display !== "none";
  if (!drawerVisible) {
    const fam = getAllFamilies()[slot];
    if (fam) { selectedFamily = fam; prodPage = 0; renderProducts(); notify(`Familia [${k}]: ${fam}`); }
  } else {
    const prod = getFilteredProducts()[prodPage * PAGE_SIZE + slot];
    if (prod) {
      if (isWeightProduct(prod)) openWeightModal(prod);
      else if (addToCart(prod.id)) notify(`[${k}] + ${getProdName(prod)}`);
    }
  }
});

/* Eventos & Firebase */
function render() { renderProducts(); renderCart(); renderHistory(); renderPurchases(); renderCashBox(); }
document.querySelector('[data-bs-target="#tab-finance"]')?.addEventListener("shown.bs.tab", renderFinance);
document.querySelector('[data-bs-target="#tab-purchases"]')?.addEventListener("shown.bs.tab", renderPurchases);
document.querySelector('[data-bs-target="#tab-cash"]')?.addEventListener("shown.bs.tab", renderCashBox);
$("topOrderBy")?.addEventListener("change", renderTopProducts);
$("payment").addEventListener("change", updatePaymentUI);
$("cashGiven").addEventListener("input", updateCashChange);
document.querySelectorAll(".quick-cash").forEach(btn => btn.addEventListener("click", () => { $("cashGiven").value = btn.dataset.cash; updateCashChange(); }));
$("closeFamilyBtn")?.addEventListener("click", () => { selectedFamily = null; renderProducts(); });
$("search").addEventListener("input", () => { prodPage = 0; renderProducts(); });
$("search").addEventListener("keydown", e => { if (e.key === "Enter" && addToCart($("search").value.trim())) $("search").value = ""; });
$("sellButton").addEventListener("click", confirmSale);
$("clearButton").addEventListener("click", () => { cart = []; $("cashGiven").value = ""; renderCart(); });
$("syncFromSheetBtn").addEventListener("click", syncProductsFromSheet);
$("exportCsvBtn").addEventListener("click", () => { const rows = [["ID","Fecha","Pago","Total"]]; salesCache.forEach(s => rows.push([s.id,s.date,s.payment,s.total])); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map(r => r.join(",")).join("\n")], { type: "text/csv" })); a.download = "ventas.csv"; a.click(); });

async function startFirebase() {
  try {
    await signInAnonymously(auth); authReady = true;
    onValue(ref(db, "products"), async snap => { if (!snap.exists()) return; const eph = products.filter(p => p.ephemeral); products = [...Object.entries(snap.val()).map(([id, p]) => ({ ...p, id })), ...eph]; await localSet("products", products.filter(p => !p.ephemeral)); cloudReady = true; $("connectionText").textContent = "Conectado"; $("connectionDot").style.background = "#10b981"; render(); syncPendingSales(); });
    onValue(ref(db, "sales"), async snap => { if (!snap.exists()) return; salesCache = Object.values(snap.val()).map(s => ({ ...s, synced: true })); await localSet("sales", salesCache); renderHistory(); });
    onValue(ref(db, "purchases"), async snap => { if (!snap.exists()) return; purchases = Object.values(snap.val()); await localSet("purchases", purchases); renderPurchases(); });
    onValue(ref(db, "cashSessions"), async snap => { if (!snap.exists()) return; cashSessions = Object.values(snap.val()); await localSet("cashSessions", cashSessions); renderCashBox(); });
  } catch (_) { $("connectionText").textContent = "Local"; $("connectionDot").style.background = "#f59e0b"; }
}

detectDeviceMode();
updatePaymentUI();
products = (await localGet("products")) || [];
salesCache = (await localGet("sales")) || [];
purchases = (await localGet("purchases")) || [];
cashSessions = (await localGet("cashSessions")) || [];
render();
startFirebase();
if (SHEETS_API_URL.startsWith("http")) syncProductsFromSheet();
