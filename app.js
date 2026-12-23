
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";

import {
  getAuth,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

import {
  getDatabase,
  ref,
  get,
  onValue,
  runTransaction
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";

/* =========================================
   1. CONFIGURACIÓN FIREBASE
========================================= */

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

/* =========================================
   2. PRODUCTOS INICIALES
========================================= */

const initialProducts = [
  {
    id: "7802500002026",
    name: "FIDEO MARIPOSAS 81",
    stock: 2,
    cost: 622,
    price: 1100
  },
  {
    id: "7802500001029",
    name: "FIDEO CABELLO CORTO",
    stock: 2,
    cost: 626,
    price: 1100
  },
  {
    id: "7808743601927",
    name: "AZUCAR GRANULADA",
    stock: 3,
    cost: 706,
    price: 1200
  },
  {
    id: "0400006837691",
    name: "FIDEO MOSTACCIOLI",
    stock: 2,
    cost: 369.50,
    price: 650
  },
  {
    id: "0400006837707",
    name: "FIDEO QUIFARO",
    stock: 4,
    cost: 369.75,
    price: 650
  },
  {
    id: "0400006837714",
    name: "FIDEO ESPIRAL",
    stock: 2,
    cost: 361.50,
    price: 650
  },
  {
    id: "0400006837684",
    name: "FIDEO CORBATA",
    stock: 2,
    cost: 361.50,
    price: 650
  }
];

/* =========================================
   3. VARIABLES
========================================= */

const DB_NAME = "caja-pos-local";
const STORE_NAME = "data";

let products = initialProducts.map(p => ({ ...p }));
let cart = [];

let cloudReady = false;
let authReady = false;
let syncing = false;

const $ = id => document.getElementById(id);

const money = value =>
  "$" + Math.round(Number(value || 0)).toLocaleString("es-CL");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function createId() {
  if (crypto.randomUUID) return crypto.randomUUID();

  return "sale-" + Date.now() + "-" +
    Math.random().toString(36).slice(2);
}

/* =========================================
   4. BASE LOCAL INDEXEDDB
========================================= */

function openLocalDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const localDBPromise = openLocalDB();

async function localGet(key) {
  const database = await localDBPromise;

  return new Promise((resolve, reject) => {
    const request = database
      .transaction(STORE_NAME)
      .objectStore(STORE_NAME)
      .get(key);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function localSet(key, value) {
  const database = await localDBPromise;

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      STORE_NAME,
      "readwrite"
    );

    transaction.objectStore(STORE_NAME).put(value, key);

    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
}

/* =========================================
   5. CARGAR INFORMACIÓN LOCAL
========================================= */

async function loadLocal() {
  try {
    const savedProducts = await localGet("products");
    const savedSales = await localGet("sales");

    if (savedProducts) {
      products = savedProducts;
    }

    if (!savedSales) {
      await localSet("sales", []);
    }

    render();

  } catch (error) {
    console.error("Error cargando datos locales:", error);
    notify("No se pudieron cargar los datos locales.");
  }
}

/* =========================================
   6. NOTIFICACIONES
========================================= */

let toastTimer;

function notify(message) {
  const toast = $("toast");

  if (!toast) return;

  toast.textContent = message;
  toast.style.display = "block";

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.style.display = "none";
  }, 4000);
}

/* =========================================
   7. RENDERIZAR PRODUCTOS
========================================= */

function renderProducts() {
  const container = $("products");
  if (!container) return;

  const query = $("search").value
    .trim()
    .toLowerCase();

  container.innerHTML = "";

  const filtered = products.filter(product => {
    return (
      product.name.toLowerCase().includes(query) ||
      product.id.includes(query)
    );
  });

  filtered.forEach(product => {
    const button = document.createElement("button");

    button.className = "product";
    button.disabled = Number(product.stock) <= 0;

    button.innerHTML = `
      <small>${escapeHTML(product.id)}</small>
      <strong>${escapeHTML(product.name)}</strong>
      <span class="price">${money(product.price)}</span>
      <small>Stock: ${Number(product.stock || 0)}</small>
    `;

    button.addEventListener("click", () => {
      addToCart(product.id);
    });

    container.appendChild(button);
  });

  $("productCount").textContent = products.length;
}

/* =========================================
   8. RENDERIZAR CARRITO
========================================= */

function calculateCartTotal() {
  return cart.reduce((total, item) => {
    const product = products.find(p => p.id === item.id);

    if (!product) return total;

    return total + Number(product.price) * item.qty;
  }, 0);
}

function renderCart() {
  const container = $("cartItems");

  if (!container) return;

  container.innerHTML = "";

  if (cart.length === 0) {
    container.innerHTML = `
      <p class="empty">
        Agrega productos para comenzar.
      </p>
    `;
  }

  cart.forEach(item => {
    const product = products.find(p => p.id === item.id);

    if (!product) return;

    const row = document.createElement("div");

    row.className = "cart-row";

    row.innerHTML = `
      <div>
        <strong>${escapeHTML(product.name)}</strong>
        <small>${money(product.price)} c/u</small>
      </div>

      <div class="qty">
        <button data-action="minus">−</button>
        <span>${item.qty}</span>
        <button data-action="plus">+</button>
      </div>
    `;

    row.querySelector('[data-action="minus"]')
      .addEventListener("click", () => {
        changeQty(item.id, -1);
      });

    row.querySelector('[data-action="plus"]')
      .addEventListener("click", () => {
        changeQty(item.id, 1);
      });

    container.appendChild(row);
  });

  $("cartTotal").textContent = money(calculateCartTotal());
}

/* =========================================
   9. AGREGAR PRODUCTOS
========================================= */

function addToCart(id) {
  const product = products.find(p => p.id === id);

  if (!product) return;

  const existing = cart.find(item => item.id === id);
  const quantity = existing ? existing.qty : 0;

  if (quantity >= Number(product.stock)) {
    return notify("No hay más unidades disponibles.");
  }

  if (existing) {
    existing.qty++;
  } else {
    cart.push({
      id,
      qty: 1
    });
  }

  renderCart();
}

/* =========================================
   10. CAMBIAR CANTIDADES
========================================= */

function changeQty(id, amount) {
  const item = cart.find(p => p.id === id);
  const product = products.find(p => p.id === id);

  if (!item || !product) return;

  if (
    amount > 0 &&
    item.qty >= Number(product.stock)
  ) {
    return notify("Stock insuficiente.");
  }

  item.qty += amount;

  if (item.qty <= 0) {
    cart = cart.filter(p => p.id !== id);
  }

  renderCart();
}

/* =========================================
   11. ESTADÍSTICAS
========================================= */

function renderStats(sales) {
  const today = new Date().toLocaleDateString("sv-SE");

  const todaySales = sales.filter(sale => {
    return sale.date.slice(0, 10) === today;
  });

  const total = todaySales.reduce(
    (sum, sale) => sum + Number(sale.total || 0),
    0
  );

  $("todayTotal").textContent = money(total);
  $("todayCount").textContent = todaySales.length;
}

/* =========================================
   12. HISTORIAL
========================================= */

async function renderHistory() {
  const sales = (await localGet("sales")) || [];

  const container = $("salesHistory");

  if (!container) return;

  container.innerHTML = "";

  sales
    .slice()
    .reverse()
    .slice(0, 30)
    .forEach(sale => {
      const row = document.createElement("tr");

      const detail = sale.items
        .map(item => `${item.name} × ${item.qty}`)
        .join(", ");

      row.innerHTML = `
        <td>${new Date(sale.date).toLocaleString("es-CL")}</td>
        <td>${escapeHTML(detail)}</td>
        <td>${escapeHTML(sale.payment)}</td>
        <td>${money(sale.total)}</td>
        <td>${sale.synced ? "Sincronizada" : "Pendiente"}</td>
      `;

      container.appendChild(row);
    });

  const pending = sales.filter(sale => !sale.synced).length;

  $("pendingCount").textContent = `${pending} pendientes`;

  renderStats(sales);
}

/* =========================================
   13. RENDER GENERAL
========================================= */

function render() {
  renderProducts();
  renderCart();
  renderHistory();
}

/* =========================================
   14. CONFIRMAR VENTA
========================================= */

async function confirmSale() {
  if (cart.length === 0) {
    return notify("El carrito está vacío.");
  }

  const pending = (await localGet("sales")) || [];

  // No permitir nuevas ventas mientras haya
  // ventas anteriores pendientes de sincronización.
  if (pending.some(sale => !sale.synced)) {
    return notify(
      "Hay una venta pendiente. Primero debemos sincronizarla."
    );
  }

  if (cart.some(item => {
    const product = products.find(p => p.id === item.id);

    return !product ||
      Number(product.stock) < item.qty;
  })) {
    return notify("Hay productos con stock insuficiente.");
  }

  const items = cart.map(item => {
    const product = products.find(p => p.id === item.id);

    return {
      id: product.id,
      name: product.name,
      qty: item.qty,
      price: Number(product.price),
      cost: Number(product.cost || 0)
    };
  });

  const sale = {
    id: createId(),
    date: new Date().toISOString(),
    payment: $("payment").value,
    items,
    total: items.reduce(
      (sum, item) => sum + item.price * item.qty,
      0
    ),
    synced: false
  };

  try {
    const sales = (await localGet("sales")) || [];

    sales.push(sale);
    await localSet("sales", sales);

    for (const item of items) {
      const product = products.find(p => p.id === item.id);
      product.stock -= item.qty;
    }

    await localSet("products", products);

    cart = [];

    render();

    notify("Venta guardada. Sincronizando...");

    await syncPendingSales();

  } catch (error) {
    console.error("Error guardando venta:", error);
    notify("No se pudo guardar la venta localmente.");
  }
}

/* =========================================
   15. INICIALIZAR PRODUCTOS EN FIREBASE
========================================= */

async function initializeProducts() {
  const productsRef = ref(db, "products");

  const result = await runTransaction(
    productsRef,
    current => {
      if (current !== null) {
        return;
      }

      const initial = {};

      initialProducts.forEach(product => {
        initial[product.id] = product;
      });

      return initial;
    },
    { applyLocally: false }
  );

  if (!result.committed) {
    console.log("Los productos ya estaban inicializados.");
  }
}

/* =========================================
   16. SINCRONIZAR VENTAS
========================================= */

async function syncPendingSales() {
  if (
    syncing ||
    !authReady ||
    !navigator.onLine ||
    !cloudReady
  ) {
    return;
  }

  syncing = true;

  try {
    const sales = (await localGet("sales")) || [];
    const pendingSales = sales.filter(s => !s.synced);

    for (const sale of pendingSales) {
      const rootRef = ref(db);

      // Leer la base antes de intentar la transacción.
      const snapshot = await get(rootRef);

      if (!snapshot.exists()) {
        notify("Firebase no contiene información.");
        console.error("Base de datos vacía.");
        break;
      }

      const currentData = snapshot.val();

      if (!currentData.products) {
        notify("No existe la rama products en Firebase.");
        console.error("No existe currentData.products");
        break;
      }

      let problem = "";

      // Validar los productos y cantidades.
      for (const item of sale.items) {
        const product = currentData.products[item.id];

        if (!product) {
          problem = `Producto no encontrado: ${item.id}`;
          break;
        }

        const quantity = Number(item.qty);

        if (!Number.isFinite(quantity) || quantity <= 0) {
          problem = `Cantidad inválida para ${item.id}`;
          break;
        }

        if (
          !Number.isFinite(Number(product.stock)) ||
          Number(product.stock) < quantity
        ) {
          problem =
            `Stock insuficiente para ${product.name}. ` +
            `Disponible: ${product.stock}, solicitado: ${quantity}.`;
          break;
        }
      }

      if (problem) {
        console.error("Venta pendiente:", sale.id, problem);
        notify(problem);
        break;
      }

      // Transacción atómica sobre la raíz.
      const result = await runTransaction(
        rootRef,
        current => {
          if (!current || !current.products) {
            problem = "No existe la estructura de productos.";
            return;
          }

          // Evitar descontar dos veces la misma venta.
          if (current.sales?.[sale.id]) {
            return current;
          }

          // Validar nuevamente dentro de la transacción.
          for (const item of sale.items) {
            const product = current.products[item.id];

            if (!product) {
              problem = `Producto no encontrado: ${item.id}`;
              return;
            }

            const quantity = Number(item.qty);

            if (
              !Number.isFinite(quantity) ||
              quantity <= 0
            ) {
              problem = `Cantidad inválida: ${item.id}`;
              return;
            }

            if (
              Number(product.stock || 0) < quantity
            ) {
              problem = `Stock insuficiente: ${product.name}`;
              return;
            }
          }

          // Descontar stock.
          for (const item of sale.items) {
            const product = current.products[item.id];

            product.stock =
              Number(product.stock || 0) -
              Number(item.qty);
          }

          // Crear la rama de ventas si no existe.
          if (!current.sales) {
            current.sales = {};
          }

          // Registrar la venta.
          current.sales[sale.id] = {
            id: sale.id,
            date: sale.date,
            payment: sale.payment,
            items: sale.items,
            total: sale.total,
            synced: true
          };

          return current;
        },
        { applyLocally: false }
      );

      if (!result.committed) {
        console.error(
          "Transacción no confirmada:",
          sale.id,
          problem || "Firebase rechazó la transacción."
        );

        notify(
          problem || "Firebase no confirmó la venta. Revisa la consola."
        );

        break;
      }

      // Marcar como sincronizada solamente después
      // de que Firebase confirme la transacción.
      sale.synced = true;

      await localSet("sales", sales);

      console.log("Venta sincronizada correctamente:", sale.id);
    }

  } catch (error) {
    console.error("Error sincronizando ventas:", error);
    notify("Error de sincronización: " + error.message);

  } finally {
    syncing = false;
    await renderHistory();
  }
}

/* =========================================
   17. ESCUCHAR CAMBIOS DE FIREBASE
========================================= */

async function startFirebase() {
  try {
    const credential = await signInAnonymously(auth);

    authReady = true;

    console.log(
      "Firebase autenticado:",
      credential.user.uid
    );

    await initializeProducts();

    const productsRef = ref(db, "products");

    onValue(
      productsRef,
      async snapshot => {
        if (!snapshot.exists()) return;

        const data = snapshot.val();

        products = Object.entries(data).map(([id, product]) => ({
          ...product,
          id
        }));

        await localSet("products", products);

        cloudReady = true;

        $("connectionText").textContent = "Conectado";
        $("connectionDot").style.background = "#4ade80";

        render();

        syncPendingSales();
      },
      error => {
        console.error("Error leyendo productos:", error);

        cloudReady = false;

        $("connectionText").textContent = "Error Firebase";
        $("connectionDot").style.background = "#f87171";
      }
    );

  } catch (error) {
    console.error("Error iniciando Firebase:", error);

    authReady = false;
    cloudReady = false;

    $("connectionText").textContent = "Modo local";
    $("connectionDot").style.background = "orange";

    notify("Firebase no está disponible.");
  }
}

/* =========================================
   18. ESTADO DE CONEXIÓN
========================================= */

function updateConnection() {
  if (!navigator.onLine) {
    $("connectionText").textContent = "Sin Internet";
    $("connectionDot").style.background = "#f87171";
  } else if (!cloudReady) {
    $("connectionText").textContent = "Conexión disponible";
    $("connectionDot").style.background = "orange";
  }
}

window.addEventListener("online", () => {
  updateConnection();
  syncPendingSales();
});

window.addEventListener("offline", updateConnection);

/* =========================================
   19. EVENTOS
========================================= */

$("search").addEventListener("input", renderProducts);

$("sellButton").addEventListener("click", confirmSale);

$("clearButton").addEventListener("click", () => {
  cart = [];
  renderCart();
});

/* =========================================
   20. INICIAR APLICACIÓN
========================================= */

await loadLocal();

updateConnection();

startFirebase();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(error => {
        console.error("Service Worker:", error);
      });
  });
}
