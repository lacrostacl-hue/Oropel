import { getProdCost, getProdName } from "./store.js";
import { isWeightProduct } from "./inventory.js";

const isoDateLocal = d => new Date(d).toLocaleDateString("sv-SE");

export function computeFinanceMetrics(state) {
  const today = isoDateLocal(Date.now());
  const todaySales = state.salesCache.filter(s => isoDateLocal(s.date || "") === today);
  const todayTotal = todaySales.reduce((a, s) => a + Number(s.total || 0), 0);

  let salesGross = 0, cogs = 0;
  const byCat = {}, byPay = {}, byDay = {};
  const byHour = Array.from({ length: 24 }, () => 0);

  for (const s of state.salesCache) {
    const t = Number(s.total || 0);
    salesGross += t;
    byPay[s.payment || "Otro"] = (byPay[s.payment || "Otro"] || 0) + t;
    const dt = new Date(s.date || "");
    if (!Number.isNaN(dt.getTime())) {
      byDay[isoDateLocal(dt).slice(5)] = (byDay[isoDateLocal(dt).slice(5)] || 0) + t;
      byHour[dt.getHours()] += t;
    }
    for (const it of s.items || []) {
      const prod = state.products.find(p => String(p.id) === String(it.id));
      const costUnit = Number(it.costNet ?? (prod ? getProdCost(prod) : 0));
      cogs += costUnit * Number(it.qty || 0);
      const cat = it.category || prod?.category || "Otros";
      byCat[cat] = (byCat[cat] || 0) + Number(it.price || 0) * Number(it.qty || 0);
    }
  }

  const purchasesNet = state.purchases.reduce((a, p) => a + Number(p.totalCostNet || 0), 0);
  let expenses = 0, expServices = 0, expFuel = 0;
  for (const sess of state.cashSessions) {
    for (const m of sess.movements || []) {
      if (m.type === "out") {
        const amt = Number(m.amount || 0);
        expenses += amt;
        if (m.category === "Servicios") expServices += amt;
        if (m.category === "Petroleo") expFuel += amt;
      }
    }
  }

  const ivaDebit = Math.round(salesGross * 19 / 119);
  const salesNet = salesGross - ivaDebit;
  const f29Estimate = ivaDebit - Math.round(purchasesNet * 0.19);
  const grossProfit = salesNet - cogs;
  const base = Math.max(0, grossProfit);

  return {
    todaySales, todayTotal, salesGross, salesNet, ivaDebit, cogs, purchasesNet, expenses, f29Estimate,
    dist60: Math.max(0, base * 0.60 - (expenses - expServices - expFuel)),
    dist20a: Math.max(0, base * 0.20 - expServices),
    dist20b: Math.max(0, base * 0.20 - expFuel),
    byCat, byPay, byDay, byHour
  };
}

export function renderTopProductsTable(tbody, orderBy, state, money, escapeHTML) {
  if (!tbody) return;
  const stats = new Map();
  for (const sale of state.salesCache) {
    for (const it of sale.items || []) {
      const id = String(it.id || it.name || "");
      const prod = state.products.find(p => String(p.id) === id);
      const qty = Number(it.qty || 0);
      const rev = Number(it.price || 0) * qty;
      const netRev = rev - Math.round(rev * 19 / 119);
      const costUnit = Number(it.costNet ?? (prod ? getProdCost(prod) : 0));
      const profit = netRev - costUnit * qty;
      const prev = stats.get(id) || { id, name: it.name || (prod ? getProdName(prod) : id), qty: 0, revenue: 0, profit: 0, isWeight: Boolean(it.grams) || isWeightProduct(prod) };
      prev.qty += qty; prev.revenue += rev; prev.profit += profit;
      stats.set(id, prev);
    }
  }
  const rows = [...stats.values()].sort((a, b) => (b[orderBy] - a[orderBy]) || (b.qty - a.qty)).slice(0, 10);
  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">Sin ventas.</td></tr>`; return; }
  tbody.innerHTML = rows.map((r, i) => {
    const prod = state.products.find(p => String(p.id) === r.id);
    const stock = Number(prod?.stock ?? 0);
    return `<tr><td>${i + 1}</td><td class="fw-semibold">${escapeHTML(r.name)}</td><td class="text-end">${r.isWeight ? `${r.qty.toFixed(2)} kg` : r.qty}</td><td class="text-end">${money(r.revenue)}</td><td class="text-end fw-bold">${money(r.profit)}</td><td class="text-end">${r.isWeight ? `${stock.toFixed(2)} kg` : `${stock} u.`}</td></tr>`;
  }).join("");
}
