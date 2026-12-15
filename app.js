/* ==========================================================================
   Customer Mobile Ordering App (Firebase Realtime 24/7) — ครัวคุณต่าย
   ========================================================================== */

const state = {
  tableNo: "1",
  categories: [],
  items: [],
  activeCategory: "all",
  searchQuery: "",
  hideSoldOut: false,
  cart: [],
  lastOrderSentAt: 0,
  modalItem: null,
  modalVariant: null,
  modalOptions: {},
  modalQty: 1,
};

const STATUS_LABELS = {
  pending: { text: "ส่งเข้าครัวแล้ว", cls: "status-pending" },
  preparing: { text: "ส่งเข้าครัวแล้ว", cls: "status-pending" },
  served: { text: "ส่งเข้าครัวแล้ว", cls: "status-pending" },
  paid: { text: "จ่ายเงินแล้ว", cls: "status-paid" },
  cancelled: { text: "ยกเลิก", cls: "status-cancelled" },
};

function qs(sel) { return document.querySelector(sel); }
function qsa(sel) { return Array.from(document.querySelectorAll(sel)); }

function formatPrice(price) {
  const num = Number(price || 0);
  if (num <= 0) return "ราคาหน้าร้าน";
  return `${num.toLocaleString("th-TH")} ฿`;
}

function getItemPriceDisplay(item) {
  if (item.variants && item.variants.length > 0) {
    const prices = item.variants.map((v) => Number(v.price || 0)).filter((p) => p > 0);
    if (prices.length === 0) return "ราคาหน้าร้าน";
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? `${min} ฿` : `${min} - ${max} ฿`;
  }
  return formatPrice(item.price);
}

let toastTimer = null;
function showToast(msg, type = "") {
  const el = qs("#toast");
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = "toast"; }, 2600);
}

function openModal(id) {
  qs(`#${id}`).classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  qs(`#${id}`).classList.remove("open");
  if (!qs(".modal-backdrop.open")) {
    document.body.style.overflow = "";
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function initTable() {
  const params = new URLSearchParams(window.location.search);
  const urlTable = params.get("table");
  if (urlTable && urlTable.trim()) {
    state.tableNo = urlTable.trim();
    localStorage.setItem("kkt_table", state.tableNo);
  } else {
    state.tableNo = localStorage.getItem("kkt_table") || "1";
  }
  updateTableUI();
  loadCart();
}

function setTable(tableNo) {
  state.tableNo = String(tableNo).trim() || "1";
  localStorage.setItem("kkt_table", state.tableNo);
  const url = new URL(window.location.href);
  url.searchParams.set("table", state.tableNo);
  window.history.replaceState({}, "", url.toString());
  updateTableUI();
  loadCart();
  renderMenu();
  updateCartBar();
}

function updateTableUI() {
  const display = /^\d+$/.test(state.tableNo) ? `โต๊ะ ${state.tableNo}` : state.tableNo;
  qs("#tableLabel").textContent = display;
  qs("#cartTableTitle").textContent = display;
  qs("#historyTableTitle").textContent = display;
}

function cartStorageKey() { return `kkt_cart_${state.tableNo}`; }

function loadCart() {
  try {
    state.cart = JSON.parse(localStorage.getItem(cartStorageKey()) || "[]");
  } catch {
    state.cart = [];
  }
}

function saveCart() {
  localStorage.setItem(cartStorageKey(), JSON.stringify(state.cart));
  updateCartBar();
}

function renderCategoryTabs() {
  const nav = qs("#categoryTabs");
  const allCount = state.items.length;

  let html = `
    <button class="cat-tab ${state.activeCategory === "all" ? "active" : ""}" data-cat="all">
      🍽️ ทั้งหมด <span class="count">(${allCount})</span>
    </button>
  `;

  for (const cat of state.categories) {
    const count = state.items.filter((it) => it.category_id === cat.id).length;
    if (count === 0) continue;
    const isActive = state.activeCategory === cat.slug;
    html += `
      <button class="cat-tab ${isActive ? "active" : ""}" data-cat="${cat.slug}">
        ${escapeHtml(cat.icon)} ${escapeHtml(cat.name)} <span class="count">(${count})</span>
      </button>
    `;
  }
  nav.innerHTML = html;

  nav.querySelectorAll(".cat-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeCategory = btn.dataset.cat;
      renderCategoryTabs();
      renderMenu();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
}

function renderCatGridModal() {
  const grid = qs("#catGrid");
  let html = `
    <button class="cat-grid-btn" data-cat="all">
      <span style="font-size:1.4rem;">🍽️</span>
      <div>
        <div style="font-weight:700;font-size:0.92rem;">เมนูทั้งหมด</div>
        <div style="font-size:0.75rem;color:var(--text-muted);">${state.items.length} รายการ</div>
      </div>
    </button>
  `;
  for (const cat of state.categories) {
    const itemsInCat = state.items.filter((i) => i.category_id === cat.id);
    if (!itemsInCat.length) continue;
    const soldOut = itemsInCat.filter((i) => !i.is_available).length;
    html += `
      <button class="cat-grid-btn" data-cat="${cat.slug}">
        <span style="font-size:1.4rem;">${escapeHtml(cat.icon)}</span>
        <div>
          <div style="font-weight:700;font-size:0.9rem;">${escapeHtml(cat.name)}</div>
          <div style="font-size:0.73rem;color:var(--text-muted);">
            ${itemsInCat.length} เมนู${soldOut ? ` • <span style="color:var(--danger)">หมด ${soldOut}</span>` : ""}
          </div>
        </div>
      </button>
    `;
  }
  grid.innerHTML = html;
  grid.querySelectorAll(".cat-grid-btn").forEach((b) => {
    b.addEventListener("click", () => {
      state.activeCategory = b.dataset.cat;
      closeModal("catModal");
      renderCategoryTabs();
      renderMenu();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
}

function getQtyInCart(itemId) {
  return state.cart
    .filter((c) => c.menu_item_id === itemId)
    .reduce((sum, c) => sum + c.quantity, 0);
}

function renderMenu() {
  const container = qs("#menuContainer");
  const q = state.searchQuery.trim().toLowerCase();

  let filteredCats = state.categories;
  if (state.activeCategory !== "all") {
    filteredCats = state.categories.filter((c) => c.slug === state.activeCategory);
  }

  let html = "";
  let totalRendered = 0;

  for (const cat of filteredCats) {
    let catItems = state.items.filter((it) => it.category_id === cat.id);
    if (q) {
      catItems = catItems.filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          (it.description || "").toLowerCase().includes(q) ||
          cat.name.toLowerCase().includes(q)
      );
    }
    if (state.hideSoldOut) {
      catItems = catItems.filter((it) => it.is_available);
    }
    if (catItems.length === 0) continue;

    totalRendered += catItems.length;
    const availCount = catItems.filter((it) => it.is_available).length;
    const soldOutCount = catItems.length - availCount;

    html += `
      <section class="category-section" id="cat-${cat.slug}">
        <div class="category-header">
          <div>
            <div class="category-title-wrap">
              <span class="category-icon">${escapeHtml(cat.icon)}</span>
              <h2 class="category-title">${escapeHtml(cat.name)}</h2>
            </div>
            ${cat.description ? `<p class="category-desc">${escapeHtml(cat.description)}</p>` : ""}
          </div>
          <div class="category-count">
            ${catItems.length} เมนู${soldOutCount > 0 ? ` • <span style="color:var(--danger);font-weight:600;">หมด ${soldOutCount}</span>` : ""}
          </div>
        </div>
        <div class="menu-list">
          ${catItems.map((item) => renderMenuCard(item)).join("")}
        </div>
      </section>
    `;
  }

  if (totalRendered === 0) {
    html = `
      <div class="empty-state">
        <div style="font-size:2.4rem;margin-bottom:8px;">🍲</div>
        <div style="font-weight:600;">ไม่พบเมนูอาหารที่ค้นหา</div>
        <div style="font-size:0.84rem;margin-top:4px;">ลองเปลี่ยนคำค้นหา หรือเลือกดูหมวดหมู่อื่น</div>
      </div>
    `;
  }

  container.innerHTML = html;

  container.querySelectorAll(".menu-card:not(.sold-out)").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.dataset.id;
      const item = state.items.find((i) => i.id === id);
      if (item && item.is_available) openItemModal(item);
    });
  });

  container.querySelectorAll(".menu-card.sold-out").forEach((card) => {
    card.addEventListener("click", () => {
      showToast("ขออภัย เมนูนี้หมดชั่วคราวครับ", "error");
    });
  });
}

function renderMenuCard(item) {
  const soldOut = !item.is_available;
  const qtyInCart = getQtyInCart(item.id);
  const variantHint =
    item.variants && item.variants.length > 0
      ? item.variants.map((v) => v.label).join(" / ")
      : "";

  return `
    <article class="menu-card ${soldOut ? "sold-out" : ""}" data-id="${escapeHtml(item.id)}">
      <div class="menu-info">
        <div class="menu-name-row">
          <h3 class="menu-name">${escapeHtml(item.name)}</h3>
          ${item.is_recommended && !soldOut ? `<span class="badge-rec">แนะนำ</span>` : ""}
          ${soldOut ? `<span class="badge-soldout">หมด</span>` : ""}
        </div>
        ${item.description ? `<p class="menu-desc">${escapeHtml(item.description)}</p>` : ""}
        <div class="menu-price-row">
          <span class="menu-price">${getItemPriceDisplay(item)}</span>
          ${variantHint ? `<span class="menu-variants-hint">${escapeHtml(variantHint)}</span>` : ""}
        </div>
      </div>
      <div class="menu-action">
        ${
          soldOut
            ? `<span class="btn-soldout-tag">หมดแล้ว</span>`
            : `<button class="btn-add" type="button">+ สั่ง</button>
               ${qtyInCart > 0 ? `<span class="in-cart-badge">ในตะกร้า ${qtyInCart}</span>` : ""}`
        }
      </div>
    </article>
  `;
}

function openItemModal(item) {
  state.modalItem = item;
  state.modalQty = 1;
  state.modalVariant = item.variants && item.variants.length > 0 ? item.variants[0] : null;
  state.modalOptions = {};
  if (item.options && item.options.length > 0) {
    for (const opt of item.options) {
      if (opt.choices && opt.choices.length > 0) {
        state.modalOptions[opt.name] = opt.choices[0];
      }
    }
  }
  qs("#modalItemName").textContent = item.name;
  qs("#modalItemCat").textContent = item.category_name || "";
  renderItemModalBody();
  updateModalFooter();
  openModal("itemModal");
}

function renderItemModalBody() {
  const item = state.modalItem;
  let html = "";

  if (item.description) {
    html += `<p style="margin:0 0 14px;font-size:0.88rem;color:var(--text-muted);">${escapeHtml(item.description)}</p>`;
  }

  if (item.variants && item.variants.length > 0) {
    html += `
      <div class="option-group">
        <span class="option-label">เลือกขนาด / ประเภท</span>
        <div class="chip-list">
          ${item.variants
            .map((v, idx) => {
              const selected = state.modalVariant && state.modalVariant.label === v.label;
              const pText = Number(v.price) > 0 ? ` (${v.price} ฿)` : "";
              return `<button type="button" class="choice-chip ${selected ? "selected" : ""}" data-vidx="${idx}">
                ${escapeHtml(v.label)}${pText}
              </button>`;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  if (item.options && item.options.length > 0) {
    item.options.forEach((opt, optIdx) => {
      html += `
        <div class="option-group">
          <span class="option-label">${escapeHtml(opt.name)}</span>
          <div class="chip-list">
            ${opt.choices
              .map((choice) => {
                const selected = state.modalOptions[opt.name] === choice;
                return `<button type="button" class="choice-chip ${selected ? "selected" : ""}"
                  data-opt-idx="${optIdx}" data-choice="${escapeHtml(choice)}">${escapeHtml(choice)}</button>`;
              })
              .join("")}
          </div>
        </div>
      `;
    });
  }

  html += `
    <div class="option-group" style="margin-bottom:0;">
      <span class="option-label">หมายเหตุเพิ่มเติม (ถ้ามี)</span>
      <textarea id="modalItemNote" class="note-input" placeholder="เช่น ไม่ใส่ผักชี, ไม่ใส่ถั่วลิสง, แยกน้ำ..."></textarea>
    </div>
  `;

  const body = qs("#modalItemBody");
  body.innerHTML = html;

  body.querySelectorAll("[data-vidx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.modalVariant = item.variants[Number(btn.dataset.vidx)];
      renderItemModalBody();
      updateModalFooter();
    });
  });

  body.querySelectorAll("[data-opt-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const opt = item.options[Number(btn.dataset.optIdx)];
      state.modalOptions[opt.name] = btn.dataset.choice;
      renderItemModalBody();
    });
  });
}

function getModalUnitPrice() {
  if (!state.modalItem) return 0;
  if (state.modalVariant) return Number(state.modalVariant.price || 0);
  return Number(state.modalItem.price || 0);
}

function updateModalFooter() {
  qs("#modalQtyVal").textContent = state.modalQty;
  const total = getModalUnitPrice() * state.modalQty;
  const priceText = total > 0 ? ` • ${total.toLocaleString("th-TH")} ฿` : " • ราคาหน้าร้าน";
  qs("#modalAddBtn").textContent = `เพิ่มลงตะกร้า${priceText}`;
}

function addModalItemToCart() {
  const item = state.modalItem;
  if (!item) return;

  const fresh = state.items.find((i) => i.id === item.id);
  if (fresh && !fresh.is_available) {
    closeModal("itemModal");
    showToast(`ขออภัย "${item.name}" เพิ่งหมดครับ`, "error");
    return;
  }

  const variantLabel = state.modalVariant ? state.modalVariant.label : "";
  const optionsText = Object.entries(state.modalOptions)
    .map(([k, v]) => `${k}: ${v}`)
    .join(" / ");
  const note = (qs("#modalItemNote")?.value || "").trim();
  const unitPrice = getModalUnitPrice();

  const existing = state.cart.find(
    (c) =>
      c.menu_item_id === item.id &&
      c.variant_label === variantLabel &&
      c.options_text === optionsText &&
      c.note === note
  );

  if (existing) {
    existing.quantity += state.modalQty;
  } else {
    state.cart.push({
      menu_item_id: item.id,
      item_name: item.name,
      variant_label: variantLabel,
      options_text: optionsText,
      unit_price: unitPrice,
      quantity: state.modalQty,
      note,
    });
  }

  saveCart();
  renderMenu();
  closeModal("itemModal");
  showToast(`เพิ่ม "${item.name}" ลงตะกร้าแล้ว`, "success");
}

function updateCartBar() {
  const count = state.cart.reduce((s, c) => s + c.quantity, 0);
  const total = state.cart.reduce((s, c) => s + Number(c.unit_price || 0) * c.quantity, 0);
  const bar = qs("#cartBar");

  if (count === 0) {
    bar.classList.add("hidden");
  } else {
    bar.classList.remove("hidden");
    qs("#cartCount").textContent = count;
    qs("#cartTotal").textContent = total > 0 ? `${total.toLocaleString("th-TH")} ฿` : "ดูรายการ";
  }
}

function renderCartModal() {
  const body = qs("#cartBody");
  const footer = qs("#cartFooter");

  if (state.cart.length === 0) {
    body.innerHTML = `<div class="empty-state"><div style="font-size:2.4rem;margin-bottom:6px;">🛒</div><div>ยังไม่มีอาหารในตะกร้า</div></div>`;
    footer.style.display = "none";
    return;
  }

  footer.style.display = "block";
  let hasSoldOut = false;

  body.innerHTML = state.cart
    .map((c, idx) => {
      const liveItem = state.items.find((i) => i.id === c.menu_item_id);
      const isSoldOut = liveItem && !liveItem.is_available;
      if (isSoldOut) hasSoldOut = true;

      const subtotal = Number(c.unit_price || 0) * c.quantity;
      const metaParts = [];
      if (c.variant_label) metaParts.push(c.variant_label);
      if (c.options_text) metaParts.push(c.options_text);
      if (c.note) metaParts.push(`หมายเหตุ: ${c.note}`);

      return `
        <div class="cart-item ${isSoldOut ? "sold-out-warn" : ""}">
          <div style="flex:1;">
            <div class="cart-item-title">
              ${escapeHtml(c.item_name)}
              ${isSoldOut ? `<span class="badge-soldout" style="margin-left:6px;">หมดแล้ว กรุณาลบออก</span>` : ""}
            </div>
            ${metaParts.length ? `<div class="cart-item-meta">${escapeHtml(metaParts.join(" • "))}</div>` : ""}
            <div style="font-size:0.86rem;font-weight:700;color:var(--brand);margin-top:4px;">
              ${subtotal > 0 ? `${subtotal.toLocaleString("th-TH")} ฿` : "ราคาหน้าร้าน"}
            </div>
          </div>
          <div class="qty-control" style="gap:8px;padding:4px 6px;">
            <button class="qty-btn" style="width:28px;height:28px;font-size:0.95rem;" data-cart-dec="${idx}">−</button>
            <span class="qty-val" style="font-size:0.9rem;">${c.quantity}</span>
            <button class="qty-btn" style="width:28px;height:28px;font-size:0.95rem;" data-cart-inc="${idx}" ${isSoldOut ? "disabled" : ""}>+</button>
          </div>
        </div>
      `;
    })
    .join("");

  const total = state.cart.reduce((s, c) => s + Number(c.unit_price || 0) * c.quantity, 0);
  qs("#cartSummaryTotal").textContent = total > 0 ? `${total.toLocaleString("th-TH")} ฿` : "ตามราคาหน้าร้าน";

  const submitBtn = qs("#submitOrderBtn");
  submitBtn.disabled = hasSoldOut;
  submitBtn.textContent = hasSoldOut
    ? "⚠️ กรุณาลบเมนูที่หมดออกจากตะกร้าก่อน"
    : "✅ ยืนยันส่งออเดอร์เข้าครัว";

  body.querySelectorAll("[data-cart-dec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.cartDec);
      if (state.cart[idx].quantity > 1) state.cart[idx].quantity -= 1;
      else state.cart.splice(idx, 1);
      saveCart();
      renderMenu();
      renderCartModal();
    });
  });

  body.querySelectorAll("[data-cart-inc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.cart[Number(btn.dataset.cartInc)].quantity += 1;
      saveCart();
      renderMenu();
      renderCartModal();
    });
  });
}

async function submitOrder() {
  if (state.cart.length === 0) return;

  // Anti-spam 10-second cooldown
  const waitSec = Math.ceil((10000 - (Date.now() - state.lastOrderSentAt)) / 1000);
  if (waitSec > 0) {
    showToast(`กรุณารออีก ${waitSec} วินาทีก่อนส่งออเดอร์ถัดไป`, "error");
    return;
  }

  const btn = qs("#submitOrderBtn");
  btn.disabled = true;
  btn.textContent = "กำลังส่งออเดอร์...";

  try {
    const order = await RestaurantDB.createOrder({
      table_no: state.tableNo,
      note: (qs("#orderNoteInput")?.value || "").trim(),
      items: state.cart,
    });
    state.lastOrderSentAt = Date.now();
    saveLocalOrderHistory(order);
    state.cart = [];
    saveCart();
    qs("#orderNoteInput").value = "";
    closeModal("cartModal");
    renderMenu();
    showToast(`ส่งออเดอร์ #${order.order_no} เข้าครัวเรียบร้อย!`, "success");
    openOrderHistory();
  } catch (err) {
    if (err.soldOutItems) {
      renderCartModal();
      showToast(`เมนูหมด: ${err.soldOutItems.join(", ")}`, "error");
    } else {
      showToast(err.message || "เกิดข้อผิดพลาด", "error");
      btn.disabled = false;
      btn.textContent = "✅ ยืนยันส่งออเดอร์เข้าครัว";
    }
  }
}

function localHistoryKey() { return `kkt_my_orders_${state.tableNo}`; }

function loadLocalOrderHistory() {
  try {
    const arr = JSON.parse(localStorage.getItem(localHistoryKey()) || "[]");
    // Keep orders from the last 12 hours only
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    return arr.filter((o) => (o.created_ts || 0) >= cutoff);
  } catch {
    return [];
  }
}

function saveLocalOrderHistory(order) {
  const list = loadLocalOrderHistory();
  list.unshift(order);
  localStorage.setItem(localHistoryKey(), JSON.stringify(list.slice(0, 30)));
}

function renderOrderHistory() {
  const body = qs("#historyBody");
  const orders = loadLocalOrderHistory();

  if (orders.length === 0) {
    body.innerHTML = `<div class="empty-state"><div style="font-size:2.2rem;margin-bottom:6px;">📋</div><div>โต๊ะนี้ยังไม่มีรายการที่สั่ง</div></div>`;
    return;
  }

  body.innerHTML = orders
    .map((o) => {
      const st = STATUS_LABELS[o.status] || { text: o.status, cls: "" };
      const itemsHtml = (o.items || [])
        .map((it) => {
          const sub = [];
          if (it.variant_label) sub.push(it.variant_label);
          if (it.options_text) sub.push(it.options_text);
          if (it.note) sub.push(`(${it.note})`);
          return `
            <div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;font-size:0.88rem;">
              <div>
                <strong>${it.quantity}x</strong> ${escapeHtml(it.item_name)}
                ${sub.length ? `<div style="font-size:0.76rem;color:var(--text-muted);">${escapeHtml(sub.join(" • "))}</div>` : ""}
              </div>
              <div style="white-space:nowrap;font-weight:600;">
                ${it.unit_price > 0 ? `${(it.unit_price * it.quantity).toLocaleString("th-TH")} ฿` : "-"}
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="order-card">
          <div class="order-card-head">
            <div>
              <strong>ออเดอร์ #${o.order_no || o.id}</strong>
              <span style="font-size:0.75rem;color:var(--text-muted);margin-left:6px;">${escapeHtml((o.created_at || "").slice(11, 16))} น.</span>
            </div>
            <span class="status-pill ${st.cls}">${st.text}</span>
          </div>
          ${itemsHtml}
          ${o.note ? `<div style="font-size:0.78rem;color:var(--warning);margin-top:4px;">📝 ${escapeHtml(o.note)}</div>` : ""}
          <div style="border-top:1px dashed var(--border);margin-top:8px;padding-top:6px;display:flex;justify-content:space-between;font-weight:700;">
            <span>รวมออเดอร์นี้</span>
            <span style="color:var(--brand);">${o.total_price > 0 ? `${o.total_price.toLocaleString("th-TH")} ฿` : "ตามราคาหน้าร้าน"}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function openOrderHistory() {
  renderOrderHistory();
  openModal("historyModal");
}

function renderTableModal() {
  const chips = qs("#tableChips");
  let html = "";
  for (let i = 1; i <= 14; i++) {
    const selected = state.tableNo === String(i);
    html += `<button type="button" class="choice-chip ${selected ? "selected" : ""}" data-tbl="${i}">โต๊ะ ${i}</button>`;
  }
  chips.innerHTML = html;
  chips.querySelectorAll("[data-tbl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTable(btn.dataset.tbl);
      closeModal("tableModal");
      showToast(`เปลี่ยนเป็น โต๊ะ ${btn.dataset.tbl} แล้ว`, "success");
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  if (RestaurantDB.isDemoMode) {
    qs("#demoBanner").style.display = "block";
  }

  initTable();

  // Real-time menu & stock subscription (instant updates!)
  RestaurantDB.subscribeMenu((data) => {
    state.categories = data.categories || [];
    state.items = data.items || [];
    if (data.restaurant) {
      qs("#shopName").textContent = data.restaurant.name;
      qs("#shopSub").textContent = data.restaurant.subtitle;
      qs("#shopTagline").textContent = data.restaurant.tagline;
      qs("#shopHours").textContent = data.restaurant.hours;
    }
    renderCategoryTabs();
    renderMenu();
    updateCartBar();
    if (qs("#cartModal").classList.contains("open")) renderCartModal();
  });

  const searchInput = qs("#searchInput");
  const searchClear = qs("#searchClear");
  searchInput.addEventListener("input", () => {
    state.searchQuery = searchInput.value;
    searchClear.classList.toggle("show", state.searchQuery.length > 0);
    renderMenu();
  });
  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    state.searchQuery = "";
    searchClear.classList.remove("show");
    renderMenu();
  });

  qs("#toggleHideSoldOut").addEventListener("click", () => {
    state.hideSoldOut = !state.hideSoldOut;
    qs("#hideSoldOutLabel").textContent = state.hideSoldOut ? "ซ่อนเมนูหมด ✓" : "แสดงทั้งหมด";
    renderMenu();
  });

  qsa("[data-close]").forEach((btn) => btn.addEventListener("click", () => closeModal(btn.dataset.close)));
  qsa(".modal-backdrop").forEach((bg) => {
    bg.addEventListener("click", (e) => { if (e.target === bg) closeModal(bg.id); });
  });

  qs("#modalQtyMinus").addEventListener("click", () => { if (state.modalQty > 1) { state.modalQty -= 1; updateModalFooter(); } });
  qs("#modalQtyPlus").addEventListener("click", () => { state.modalQty += 1; updateModalFooter(); });
  qs("#modalAddBtn").addEventListener("click", addModalItemToCart);

  qs("#cartBar").addEventListener("click", () => { renderCartModal(); openModal("cartModal"); });
  qs("#submitOrderBtn").addEventListener("click", submitOrder);

  qs("#btnOpenHistory").addEventListener("click", openOrderHistory);
  qs("#btnOpenCategories").addEventListener("click", () => { renderCatGridModal(); openModal("catModal"); });
  qs("#tableBtn").addEventListener("click", () => { renderTableModal(); openModal("tableModal"); });
  qs("#applyCustomTable").addEventListener("click", () => {
    const val = qs("#customTableInput").value.trim();
    if (val) {
      setTable(val);
      qs("#customTableInput").value = "";
      closeModal("tableModal");
      showToast(`เปลี่ยนเป็น "${val}" แล้ว`, "success");
    }
  });
});
