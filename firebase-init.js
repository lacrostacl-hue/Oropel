(function () {
  const firebaseConfig = {
    apiKey: "AIzaSyAFKqRqPC0Z7rrqREo2HcdP_wfK1dwbt1k",
    authDomain: "oropel-46dc5.firebaseapp.com",
    databaseURL: "https://oropel-46dc5-default-rtdb.firebaseio.com",
    projectId: "oropel-46dc5",
    storageBucket: "oropel-46dc5.firebasestorage.app",
    messagingSenderId: "430068742177",
    appId: "1:430068742177:web:f37a0ea62d05c3d7aacb60"
  };

  if (!window.firebase) {
    console.warn("Firebase SDK compat no está cargado; se usará REST/local fallback.");
    return;
  }

  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }

  const db = firebase.database();
  window.OROPEL_DB = db;

  function normalizarLista(val) {
    if (!val) return [];
    if (Array.isArray(val)) {
      return val
        .map((item, idx) => (item ? { id: item.id ?? String(idx), ...item } : null))
        .filter(Boolean);
    }
    return Object.entries(val).map(([id, data]) => ({
      id,
      ...(data && typeof data === "object" ? data : {})
    }));
  }

  function extraerVentas(ruta, val) {
    if (!val) return [];
    if ((ruta === "oropel_pos" || ruta === "oropel_pos_v12") && typeof val === "object" && !Array.isArray(val)) {
      return normalizarLista(val.sales);
    }
    return normalizarLista(val);
  }

  function escucharNodoVentas(ruta) {
    db.ref(ruta).on(
      "value",
      (snap) => {
        const lista = extraerVentas(ruta, snap.val());
        if (lista.length || !Array.isArray(window.OROPEL_SALES) || !window.OROPEL_SALES.length) {
          window.OROPEL_SALES = lista;
          window.OROPEL_SALES_SOURCE = `Firebase (${ruta})`;
          window.dispatchEvent(
            new CustomEvent("oropel:ventas-actualizadas", { detail: { ruta, lista } })
          );
        }
      },
      (err) => {
        console.error(`Error leyendo Firebase en "${ruta}":`, err);
        window.OROPEL_FIREBASE_ERROR = err;
        window.dispatchEvent(
          new CustomEvent("oropel:firebase-error", { detail: { ruta, err } })
        );
      }
    );
  }

  const rutasCandidatas = [
    "oropel_pos/sales",
    "oropel_pos",
    "ventas",
    "oropel/ventas",
    "pos/ventas",
    "historial"
  ];
  rutasCandidatas.forEach(escucharNodoVentas);
})();
