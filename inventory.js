import { ref, set } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { createId, getProdCost, getProdName, localSet } from "./store.js";
import { postSheetSafe } from "./sync.js";

export function isWeightProduct(p) {
  return Boolean(p?.byWeight) || String(p?.unit || "").toLowerCase() === "kg" || ["carnes", "carne", "carniceria", "carnicería"].includes(String(p?.category || "").toLowerCase());
}

export function canAddToCart(product, cart, requestedQty = 1) {
  if (!product) return { ok: false, reason: "Producto no existe." };
  if (product.ephemeral) return { ok: true };
  const inCart = cart.filter(c => c.id === product.id).reduce((s, c) => s + Number(c.qty || 0), 0);
  const avail = Number(product.stock || 0);
  if (inCart + Number(requestedQty || 0) > avail + 1e-9) {
    return { ok: false, reason: `Stock insuficiente (disponible: ${avail}).` };
  }
  return { ok: true };
}

export async function recordStockMovement(db, sheetsUrl, state, authReady, entry) {
  const mov = { id: createId(), date: new Date().toISOString(), ...entry };
  state.stockMovements.push(mov);
  await localSet("stockMovements", state.stockMovements);
  if (authReady) await set(ref(db, `stockMovements/${mov.id}`), mov);
  await postSheetSafe(sheetsUrl, { action: "addStockMovement", movement: mov });
  return mov;
}

export async function applyPurchaseOrAdjustment(db, sheetsUrl, state, authReady, payload) {
  const { id, name, category, mode, editedStock, qtyBought, costNet, price, supplier, payment, operator } = payload;
  const idx = state.products.findIndex(p => !p.ephemeral && String(p.id) === String(id));
  const prev = idx >= 0 ? state.products[idx] : null;
  const prevStock = Number(prev?.stock || 0);
  const prevCost = getProdCost(prev);

  const finalStock = prev
    ? (mode === "set" ? Math.max(0, editedStock) : Math.max(0, prevStock + qtyBought))
    : Math.max(0, qtyBought || editedStock);

  const boughtQty = mode === "set" ? Math.max(0, finalStock - prevStock) : Math.max(0, qtyBought);
  const cpp = (prevStock + boughtQty) > 0
    ? Math.round(((prevStock * prevCost) + (boughtQty * costNet)) / (prevStock + boughtQty))
    : Math.round(costNet);

  const product = prev
    ? { ...prev, name, category, stock: finalStock, costNet: cpp, costGross: Math.round(cpp * 1.19), price }
    : { id, name, category, byWeight: isWeightProduct({ category }), unit: isWeightProduct({ category }) ? "kg" : "u", stock: finalStock, costNet: Math.round(costNet), costGross: Math.round(costNet * 1.19), price, source: "Compra" };

  if (idx >= 0) state.products[idx] = product; else state.products.push(product);

  const purchase = {
    id: createId(),
    date: new Date().toISOString(),
    productId: id,
    name,
    category,
    mode,
    qtyBought: boughtQty,
    stockAfter: finalStock,
    costNet: Math.round(costNet),
    cppAfter: cpp,
    totalCostNet: Math.round(boughtQty * costNet),
    price,
    supplier: supplier || "",
    payment,
    operator
  };

  state.purchases.push(purchase);
  await localSet("products", state.products.filter(p => !p.ephemeral));
  await localSet("purchases", state.purchases);
  if (authReady) {
    await set(ref(db, `products/${id}`), product);
    await set(ref(db, `purchases/${purchase.id}`), purchase);
  }
  await postSheetSafe(sheetsUrl, { action: "upsertProduct", product });
  await postSheetSafe(sheetsUrl, { action: "addPurchase", purchase });

  await recordStockMovement(db, sheetsUrl, state, authReady, {
    productId: id,
    productName: name,
    type: mode === "set" ? "adjust" : "in",
    delta: finalStock - prevStock,
    balanceAfter: finalStock,
    reason: mode === "set" ? "Ajuste inventario" : `Compra (${supplier || "Sin proveedor"})`,
    operator
  });

  return { product, purchase };
}

export async function archiveOrDeleteProduct(db, sheetsUrl, state, authReady, id, operator) {
  const prod = state.products.find(p => String(p.id) === String(id));
  if (!prod) return;
  const hasHistory = state.stockMovements.some(m => String(m.productId) === String(id)) || state.salesCache.some(s => (s.items || []).some(i => String(i.id) === String(id)));
  if (hasHistory) {
    prod.archived = true;
    prod.stock = 0;
    await localSet("products", state.products.filter(p => !p.ephemeral));
    if (authReady) await set(ref(db, `products/${id}`), prod);
    await postSheetSafe(sheetsUrl, { action: "upsertProduct", product: prod });
    state.auditLogs.push({ id: createId(), date: new Date().toISOString(), action: "ARCHIVE_PRODUCT", refId: id, detail: `Archivado con historial: ${getProdName(prod)}`, operator });
    await localSet("auditLogs", state.auditLogs);
    return "archived";
  }
  state.products = state.products.filter(p => String(p.id) !== String(id));
  await localSet("products", state.products.filter(p => !p.ephemeral));
  await postSheetSafe(sheetsUrl, { action: "deleteProduct", id });
  return "deleted";
}
