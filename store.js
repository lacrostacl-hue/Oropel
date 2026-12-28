const DB_NAME = "caja-pos-local";
const STORE_NAME = "data";

const dbPromise = new Promise((resolve, reject) => {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME); };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export const localGet = async key => {
  const d = await dbPromise;
  return new Promise((res, rej) => { const r = d.transaction(STORE_NAME).objectStore(STORE_NAME).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
};

export const localSet = async (key, val) => {
  const d = await dbPromise;
  return new Promise((res, rej) => { const tx = d.transaction(STORE_NAME, "readwrite"); tx.objectStore(STORE_NAME).put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
};

export const normText = v => String(v ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
export const getProdName = p => String(p?.name ?? p?.nombre ?? p?.title ?? p?.description ?? "").trim();
export const getProdCode = p => String(p?.id ?? p?.code ?? p?.barcode ?? "").trim();
export const getProdCost = p => Number(p?.costNet ?? p?.cost ?? p?.costo ?? 0);
export const getProdPrice = p => Number(p?.price ?? p?.precio ?? 0);
export const createId = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function exportSalesCsvExcel(sales) {
  const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["ID", "Fecha", "Pago", "Cliente", "Estado", "Total", "Usuario"]];
  sales.forEach(s => rows.push([s.id, s.date, s.payment, s.customer || "", s.syncStatus || (s.synced ? "synced" : "pending"), s.total, s.operator || "Sistema"]));
  const bom = "\uFEFF";
  const csv = bom + rows.map(r => r.map(esc).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = `ventas-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}
