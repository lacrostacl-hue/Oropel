window.OROPEL_APP = (() => {
  const CLP = (n) => `$${Math.round(Number(n || 0)).toLocaleString("es-CL")}`;

  function getVentasLocal() {
    const keys = ["oropel_ventas", "oropel_pos_ventas", "ventas_pos", "historial_ventas"];
    for (const k of keys) {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : Object.values(parsed || {});
        if (arr.length) return { ventas: arr, origen: `localStorage (${k})` };
      } catch (_) {}
    }
    return { ventas: [], origen: "sin datos" };
  }

  return { CLP, getVentasLocal };
})();
