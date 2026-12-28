import { ref, onValue, runTransaction, set } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { localSet } from "./store.js";

export async function postSheetSafe(url, payload) {
  if (!url?.startsWith("http")) return false;
  try {
    const res = await fetch(url, { method: "POST", body: JSON.stringify(payload) });
    return res.ok;
  } catch (_) {
    return false;
  }
}

export async function syncProductsFromSheetUpsert(url, state, db, authReady, onRender, onNotify) {
  if (!url?.startsWith("http")) return;
  try {
    const data = await (await fetch(`${url}?action=products`)).json();
    if (!data.ok || !Array.isArray(data.products)) return;
    const map = new Map(state.products.filter(p => !p.ephemeral).map(p => [String(p.id), p]));
    for (const incoming of data.products) {
      const id = String(incoming.id ?? incoming.code ?? "").trim();
      if (!id) continue;
      const prev = map.get(id);
      map.set(id, prev ? { ...prev, ...incoming, id, stock: Number(incoming.stock ?? prev.stock ?? 0) } : { ...incoming, id });
    }
    const eph = state.products.filter(p => p.ephemeral);
    state.products = [...map.values(), ...eph];
    await localSet("products", state.products.filter(p => !p.ephemeral));
    if (authReady) {
      for (const p of map.values()) await set(ref(db, `products/${p.id}`), p);
    }
    onRender();
    onNotify(`Excel actualizado sin borrar catálogo (${map.size}).`);
  } catch (_) {
    onNotify("Error al sincronizar Excel.");
  }
}

export function attachFirebaseListeners(db, state, callbacks) {
  const { onRender, onSales, onPurchases, onCash, onCredits, onAudit, onMovements, onStatus } = callbacks;

  onValue(ref(db, "products"), async snap => {
    if (!snap.exists()) return;
    const eph = state.products.filter(p => p.ephemeral);
    const remote = Object.entries(snap.val()).map(([id, p]) => ({ ...p, id }));
    state.products = [...remote, ...eph];
    await localSet("products", remote);
    state.cloudReady = true;
    onStatus("Conectado", "#10b981");
    onRender();
  });

  onValue(ref(db, "sales"), async snap => {
    const remote = snap.exists() ? Object.values(snap.val()).map(s => ({ ...s, synced: true, syncStatus: "synced" })) : [];
    const remoteIds = new Set(remote.map(s => s.id));
    const localPendingOrError = state.salesCache.filter(s => !remoteIds.has(s.id) && (s.syncStatus === "pending" || s.syncStatus === "error" || !s.synced));
    state.salesCache = [...remote, ...localPendingOrError];
    await localSet("sales", state.salesCache);
    onSales();
  });

  onValue(ref(db, "purchases"), async snap => { if (!snap.exists()) return; state.purchases = Object.values(snap.val()); await localSet("purchases", state.purchases); onPurchases(); });
  onValue(ref(db, "cashSessions"), async snap => { if (!snap.exists()) return; state.cashSessions = Object.values(snap.val()); await localSet("cashSessions", state.cashSessions); onCash(); });
  onValue(ref(db, "creditPayments"), async snap => { if (!snap.exists()) return; state.creditPayments = Object.values(snap.val()); await localSet("creditPayments", state.creditPayments); onCredits(); });
  onValue(ref(db, "auditLogs"), async snap => { if (!snap.exists()) return; state.auditLogs = Object.values(snap.val()); await localSet("auditLogs", state.auditLogs); onAudit(); });
  onValue(ref(db, "stockMovements"), async snap => { if (!snap.exists()) return; state.stockMovements = Object.values(snap.val()); await localSet("stockMovements", state.stockMovements); onMovements(); });
}

export async function flushPendingSalesQueue(db, sheetsUrl, state, authReady, onRender) {
  if (state.syncing || !authReady || !navigator.onLine || !state.cloudReady) return;
  state.syncing = true;
  try {
    for (const sale of state.salesCache.filter(s => s.syncStatus !== "synced")) {
      try {
        const res = await runTransaction(ref(db), cur => {
          if (!cur) return cur;
          cur.sales = cur.sales || {};
          if (cur.sales[sale.id]) return cur;
          cur.products = cur.products || {};
          for (const item of sale.items || []) {
            if (item.ephemeral) continue;
            const prod = cur.products[item.id];
            if (!prod) return;
            const nextStock = Number(prod.stock || 0) - Number(item.qty || 0);
            if (nextStock < 0) return;
            prod.stock = nextStock;
          }
          cur.sales[sale.id] = { ...sale, synced: true, syncStatus: "synced" };
          return cur;
        }, { applyLocally: false });

        if (res.committed) {
          sale.synced = true;
          sale.syncStatus = "synced";
          sale.syncError = "";
          await postSheetSafe(sheetsUrl, { action: "upsertSale", sale });
        } else {
          sale.syncStatus = "error";
          sale.syncError = "Stock insuficiente en nube";
        }
      } catch (err) {
        sale.syncStatus = "error";
        sale.syncError = err?.message || "Error de red";
      }
    }
    await localSet("sales", state.salesCache);
  } finally {
    state.syncing = false;
    onRender();
  }
}
