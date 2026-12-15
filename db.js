/* ==========================================================================
   Unified Real-Time Data Layer (Firebase Realtime Database + Auth Security)
   สำหรับระบบสั่งอาหาร ครัวคุณต่าย (GitHub Pages 24/7 ฟรี)
   ========================================================================== */

(function () {
  const cfg = window.FIREBASE_CONFIG || {};
  const isConfigured =
    typeof firebase !== "undefined" &&
    cfg.apiKey &&
    !String(cfg.apiKey).includes("PASTE_YOUR") &&
    cfg.databaseURL &&
    !String(cfg.databaseURL).includes("PASTE_YOUR");

  let rtdb = null;
  let fbAuth = null;
  if (isConfigured) {
    if (!firebase.apps.length) {
      firebase.initializeApp(cfg);
    }
    rtdb = firebase.database();
    if (typeof firebase.auth === "function") {
      fbAuth = firebase.auth();
    }
  }

  const LS_MENU_KEY = "kkt_cloud_demo_menu_v1";
  const LS_ORDERS_KEY = "kkt_cloud_demo_orders_v1";

  function nowStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function makeOrderNo() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const rand = String(Math.floor(10 + Math.random() * 89));
    return Number(`${pad(d.getHours())}${pad(d.getMinutes())}${rand}`);
  }

  function buildSeedMap() {
    const seed = window.DEFAULT_MENU_SEED;
    const catsMap = {};
    for (const c of seed.categories) catsMap[c.id] = c;
    const itemsMap = {};
    for (const it of seed.items) itemsMap[it.id] = it;
    return { categories: catsMap, items: itemsMap };
  }

  function normalizeMenuSnapshot(rawCats, rawItems) {
    const seed = window.DEFAULT_MENU_SEED;
    const catList = rawCats ? Object.values(rawCats) : seed.categories;
    catList.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

    const catById = {};
    for (const c of catList) catById[c.id] = c;

    const itemList = rawItems ? Object.values(rawItems) : seed.items;
    itemList.forEach((it) => {
      const c = catById[it.category_id];
      it.category_name = c ? c.name : "";
      it.category_slug = c ? c.slug : "";
      it.variants = Array.isArray(it.variants) ? it.variants : [];
      it.options = Array.isArray(it.options) ? it.options : [];
      it.is_available = it.is_available !== false;
    });
    itemList.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

    const soldOut = itemList.filter((i) => !i.is_available).length;
    return {
      restaurant: seed.restaurant,
      categories: catList,
      items: itemList,
      stats: {
        total: itemList.length,
        available: itemList.length - soldOut,
        sold_out: soldOut,
      },
    };
  }

  // ---------- LocalStorage Demo Helpers ----------
  function lsGetMenu() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(LS_MENU_KEY)); } catch {}
    if (!raw || !raw.categories || !raw.items) {
      raw = buildSeedMap();
      localStorage.setItem(LS_MENU_KEY, JSON.stringify(raw));
    }
    return raw;
  }

  function lsSaveMenu(raw) {
    localStorage.setItem(LS_MENU_KEY, JSON.stringify(raw));
    lsNotifyMenu();
  }

  function lsGetOrders() {
    try { return JSON.parse(localStorage.getItem(LS_ORDERS_KEY) || "{}"); } catch { return {}; }
  }

  function lsSaveOrders(map) {
    localStorage.setItem(LS_ORDERS_KEY, JSON.stringify(map));
    lsNotifyOrders();
  }

  const menuListeners = [];
  const orderListeners = [];

  function lsNotifyMenu() {
    const raw = lsGetMenu();
    const data = normalizeMenuSnapshot(raw.categories, raw.items);
    menuListeners.forEach((cb) => cb(data));
  }

  function lsNotifyOrders() {
    const map = lsGetOrders();
    const list = Object.values(map).sort((a, b) => (b.created_ts || 0) - (a.created_ts || 0));
    orderListeners.forEach((cb) => cb(list));
  }

  if (!isConfigured) {
    window.addEventListener("storage", (e) => {
      if (e.key === LS_MENU_KEY) lsNotifyMenu();
      if (e.key === LS_ORDERS_KEY) lsNotifyOrders();
    });
  }

  // ---------- Firebase Auto-Seed (Admin Only) ----------
  async function ensureFirebaseSeededAsAdmin() {
    if (!rtdb) return;
    if (fbAuth && !fbAuth.currentUser) return;
    try {
      const snap = await rtdb.ref("menu/categories").once("value");
      if (!snap.exists()) {
        await rtdb.ref("menu").set(buildSeedMap());
      }
    } catch {}
  }

  // ---------- Public API ----------
  window.RestaurantDB = {
    isDemoMode: !isConfigured,

    // Auth helpers for Admin page
    onAuthStateChanged(callback) {
      if (!isConfigured || !fbAuth) {
        callback({ email: "demo@local" });
        return;
      }
      fbAuth.onAuthStateChanged((user) => callback(user));
    },

    async signIn(email, password) {
      if (!isConfigured || !fbAuth) return { email };
      await fbAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
      const cred = await fbAuth.signInWithEmailAndPassword(email, password);
      await ensureFirebaseSeededAsAdmin();
      return cred.user;
    },

    async signOut() {
      if (!isConfigured || !fbAuth) return;
      await fbAuth.signOut();
    },

    subscribeMenu(callback) {
      if (!isConfigured) {
        menuListeners.push(callback);
        lsNotifyMenu();
        return;
      }
      ensureFirebaseSeededAsAdmin().finally(() => {
        rtdb.ref("menu").on("value", (snap) => {
          const val = snap.val() || {};
          callback(normalizeMenuSnapshot(val.categories, val.items));
        });
      });
    },

    subscribeOrders(callback) {
      if (!isConfigured) {
        orderListeners.push(callback);
        lsNotifyOrders();
        return;
      }
      rtdb.ref("orders").on("value", (snap) => {
        const val = snap.val() || {};
        const list = Object.entries(val).map(([key, o]) => ({ ...o, id: key }));
        list.sort((a, b) => (b.created_ts || 0) - (a.created_ts || 0));
        callback(list);
      });
    },

    async setItemAvailability(itemId, isAvailable) {
      if (!isConfigured) {
        const raw = lsGetMenu();
        if (raw.items[itemId]) {
          raw.items[itemId].is_available = !!isAvailable;
          lsSaveMenu(raw);
        }
        return;
      }
      await rtdb.ref(`menu/items/${itemId}/is_available`).set(!!isAvailable);
    },

    async saveMenuItem(payload) {
      const id = payload.id || `item_${Date.now()}`;
      if (!isConfigured) {
        const raw = lsGetMenu();
        const existing = raw.items[id] || {};
        raw.items[id] = {
          ...existing,
          id,
          category_id: payload.category_id,
          name: payload.name,
          price: Number(payload.price || 0),
          description: payload.description || "",
          is_recommended: !!payload.is_recommended,
          is_available: payload.is_available !== false,
          variants: existing.variants || [],
          options: existing.options || [],
          sort_order: existing.sort_order || 999,
        };
        lsSaveMenu(raw);
        return;
      }
      const ref = rtdb.ref(`menu/items/${id}`);
      const snap = await ref.once("value");
      const existing = snap.val() || {};
      await ref.set({
        ...existing,
        id,
        category_id: payload.category_id,
        name: payload.name,
        price: Number(payload.price || 0),
        description: payload.description || "",
        is_recommended: !!payload.is_recommended,
        is_available: payload.is_available !== false,
        variants: existing.variants || [],
        options: existing.options || [],
        sort_order: existing.sort_order || 999,
      });
    },

    async deleteMenuItem(itemId) {
      if (!isConfigured) {
        const raw = lsGetMenu();
        delete raw.items[itemId];
        lsSaveMenu(raw);
        return;
      }
      await rtdb.ref(`menu/items/${itemId}`).remove();
    },

    async createOrder({ table_no, note, items }) {
      let currentItemsMap = {};
      if (!isConfigured) {
        currentItemsMap = lsGetMenu().items;
      } else {
        const snap = await rtdb.ref("menu/items").once("value");
        currentItemsMap = snap.val() || buildSeedMap().items;
      }

      const soldOutNames = [];
      let totalPrice = 0;
      const cleanItems = [];

      for (const req of items) {
        const live = currentItemsMap[req.menu_item_id];
        if (!live) continue;
        if (live.is_available === false) {
          soldOutNames.push(live.name);
          continue;
        }
        const qty = Math.min(50, Math.max(1, Number(req.quantity || 1)));
        const unitPrice = Number(req.unit_price || live.price || 0);
        totalPrice += unitPrice * qty;
        cleanItems.push({
          menu_item_id: live.id,
          item_name: live.name,
          variant_label: String(req.variant_label || "").slice(0, 60),
          options_text: String(req.options_text || "").slice(0, 120),
          unit_price: unitPrice,
          quantity: qty,
          note: String(req.note || "").slice(0, 120),
        });
      }

      if (soldOutNames.length > 0) {
        const err = new Error("มีบางเมนูที่เพิ่งหมด");
        err.soldOutItems = Array.from(new Set(soldOutNames));
        throw err;
      }
      if (cleanItems.length === 0) {
        throw new Error("กรุณาเลือกเมนูอาหารอย่างน้อย 1 รายการ");
      }

      const ts = Date.now();
      const orderNo = makeOrderNo();
      const order = {
        order_no: orderNo,
        created_ts: ts,
        table_no: String(table_no).slice(0, 20),
        status: "pending",
        note: String(note || "").slice(0, 200),
        total_price: totalPrice,
        created_at: nowStr(),
        items: cleanItems,
      };

      if (!isConfigured) {
        const id = `ord_${ts}`;
        order.id = id;
        const map = lsGetOrders();
        map[id] = order;
        lsSaveOrders(map);
        return order;
      }

      const newRef = rtdb.ref("orders").push();
      order.id = newRef.key;
      await newRef.set(order);
      return order;
    },

    async setOrderStatus(orderId, status) {
      if (!isConfigured) {
        const map = lsGetOrders();
        if (map[orderId]) {
          map[orderId].status = status;
          lsSaveOrders(map);
        }
        return;
      }
      await rtdb.ref(`orders/${orderId}/status`).set(status);
    },

    async checkoutTable(tableNo) {
      const target = String(tableNo);
      if (!isConfigured) {
        const map = lsGetOrders();
        for (const key of Object.keys(map)) {
          const o = map[key];
          if (String(o.table_no) === target && ["pending", "preparing", "served"].includes(o.status)) {
            o.status = "paid";
          }
        }
        lsSaveOrders(map);
        return;
      }
      const snap = await rtdb.ref("orders").once("value");
      const val = snap.val() || {};
      const updates = {};
      for (const [key, o] of Object.entries(val)) {
        if (String(o.table_no) === target && ["pending", "preparing", "served"].includes(o.status)) {
          updates[`orders/${key}/status`] = "paid";
        }
      }
      if (Object.keys(updates).length > 0) {
        await rtdb.ref().update(updates);
      }
    },
  };
})();
