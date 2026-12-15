/* ==========================================================================
   Admin & Kitchen Dashboard (Firebase Realtime 24/7) — ครัวคุณต่าย (14 โต๊ะ)
   ========================================================================== */

const TOTAL_TABLES = 14;

const adminState = {
  categories: [],
  items: [],
  allOrders: [],
  lastOrderTs: 0,
  initializedOrders: false,
  subscriptionsStarted: false,
  soundEnabled: true,
  openTableNo: null,
};

const STATUS_MAP = {
  pending: { text: "สั่งอาหารแล้ว", cls: "status-pending" },
  preparing: { text: "สั่งอาหารแล้ว", cls: "status-pending" },
  served: { text: "สั่งอาหารแล้ว", cls: "status-pending" },
  paid: { text: "จ่ายเงิน / เคลียร์แล้ว", cls: "status-paid" },
  cancelled: { text: "ยกเลิก", cls: "status-cancelled" },
};

function qs(sel) { return document.querySelector(sel); }
function qsa(sel) { return Array.from(document.querySelectorAll(sel)); }

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTableLabel(tableNo) {
  return /^\d+$/.test(String(tableNo)) ? `โต๊ะ ${tableNo}` : String(tableNo);
}

let toastTimer = null;
function showToast(msg, type = "") {
  const el = qs("#toast");
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = "toast"; }, 2800);
}

function playDing() {
  if (!adminState.soundEnabled) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const notes = [880, 1174, 1568];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const t = ctx.currentTime + i * 0.13;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.65, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch {}
}

function getThaiVoice() {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  return (
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("th")) ||
    voices.find((v) => /thai/i.test(v.name || "")) ||
    null
  );
}

function speakThai(text, interrupt = false) {
  if (!("speechSynthesis" in window)) {
    showToast("เบราว์เซอร์นี้ไม่รองรับเสียงอ่าน", "error");
    return;
  }
  try {
    if (interrupt) window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "th-TH";
    utter.volume = 1.0;
    utter.rate = 0.92;
    utter.pitch = 1.0;
    const thVoice = getThaiVoice();
    if (thVoice) utter.voice = thVoice;
    window.speechSynthesis.speak(utter);
  } catch {}
}

function buildOrderSpeechText(order, includePrefix = true) {
  const tbl = formatTableLabel(order.table_no);
  const parts = [];
  if (includePrefix) {
    parts.push(`มีออเดอร์เข้าใหม่ ${tbl}`);
  } else {
    parts.push(`ออเดอร์ ${tbl}`);
  }
  const items = order.items || [];
  items.forEach((it, idx) => {
    let line = `รายการที่ ${idx + 1}, ${it.item_name}`;
    if (it.variant_label) line += ` ${it.variant_label}`;
    line += ` จำนวน ${it.quantity} ที่`;
    if (it.options_text) {
      const cleanOpt = it.options_text
        .replace(/ระดับความเผ็ด:\s*/g, "")
        .replace(/ปลาร้า:\s*/g, "")
        .replace(/น้ำซุป:\s*/g, "")
        .replace(/\//g, ", ");
      line += `, ${cleanOpt}`;
    }
    if (it.note) line += `, หมายเหตุ ${it.note}`;
    parts.push(line);
  });
  if (order.note) {
    parts.push(`หมายเหตุเพิ่มเติม, ${order.note}`);
  }
  return parts.join(" ... ");
}

function announceNewOrder(order) {
  if (!adminState.soundEnabled || !order) return;
  playDing();
  const text = buildOrderSpeechText(order, true);
  setTimeout(() => speakThai(text, false), 450);
}

function speakTableAllOrders(tableNo, activeOrders) {
  if (!activeOrders || activeOrders.length === 0) return;
  const tbl = formatTableLabel(tableNo);
  const parts = [`สรุปรายการ ${tbl}`];
  let idx = 1;
  for (const o of activeOrders) {
    for (const it of o.items || []) {
      let line = `รายการที่ ${idx++}, ${it.item_name}`;
      if (it.variant_label) line += ` ${it.variant_label}`;
      line += ` ${it.quantity} ที่`;
      if (it.options_text) {
        line += `, ${it.options_text.replace(/ระดับความเผ็ด:\s*/g, "").replace(/ปลาร้า:\s*/g, "").replace(/\//g, ", ")}`;
      }
      if (it.note) line += `, ${it.note}`;
      parts.push(line);
    }
  }
  speakThai(parts.join(" ... "), true);
}

function openModal(id) { qs(`#${id}`).classList.add("open"); }
function closeModal(id) {
  qs(`#${id}`).classList.remove("open");
  if (id === "tableDetailModal") adminState.openTableNo = null;
}

// ---------- 14-Table Separated View ----------
function getAllTableNumbers() {
  const list = [];
  for (let i = 1; i <= TOTAL_TABLES; i++) list.push(String(i));
  for (const o of adminState.allOrders) {
    if (["pending", "preparing", "served"].includes(o.status) && !list.includes(String(o.table_no))) {
      list.push(String(o.table_no));
    }
  }
  return list;
}

function getActiveOrdersForTable(tableNo) {
  return adminState.allOrders.filter(
    (o) => String(o.table_no) === String(tableNo) && ["pending", "preparing", "served"].includes(o.status)
  );
}

function renderTablesGrid() {
  const grid = qs("#tablesGrid");
  const onlyActive = qs("#onlyActiveTablesChk")?.checked;
  const tables = getAllTableNumbers();

  let html = "";
  let rendered = 0;

  for (const tbl of tables) {
    const activeOrders = getActiveOrdersForTable(tbl);
    if (onlyActive && activeOrders.length === 0) continue;
    rendered += 1;

    const hasOrders = activeOrders.length > 0;
    const totalAmount = activeOrders.reduce((s, o) => s + Number(o.total_price || 0), 0);

    const itemMap = new Map();
    for (const o of activeOrders) {
      for (const it of o.items || []) {
        const key = it.item_name + (it.variant_label ? ` (${it.variant_label})` : "");
        itemMap.set(key, (itemMap.get(key) || 0) + Number(it.quantity || 1));
      }
    }
    const entries = Array.from(itemMap.entries());
    const totalDishes = entries.reduce((s, [, q]) => s + q, 0);

    let itemsPreviewHtml = "";
    if (entries.length === 0) {
      itemsPreviewHtml = `<div style="font-size:0.8rem;color:var(--text-muted);padding:10px 0;">ยังไม่มีรายการสั่ง</div>`;
    } else {
      const shown = entries.slice(0, 5);
      const more = entries.length - shown.length;
      itemsPreviewHtml = `
        <ul class="table-items-preview">
          ${shown
            .map(
              ([name, qty]) => `
            <li>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</span>
              <strong style="color:var(--brand);white-space:nowrap;">x${qty}</strong>
            </li>`
            )
            .join("")}
          ${more > 0 ? `<li style="color:var(--text-muted);font-size:0.78rem;">...และอีก ${more} รายการ (คลิกดูทั้งหมด)</li>` : ""}
        </ul>
      `;
    }

    html += `
      <button type="button" class="table-card ${hasOrders ? "state-pending" : "state-empty"}" data-open-table="${escapeHtml(tbl)}">
        <div class="table-card-head">
          <span class="table-num-badge">🪑 ${escapeHtml(formatTableLabel(tbl))}</span>
          <span class="status-pill ${hasOrders ? "status-pending" : "status-paid"}">
            ${hasOrders ? `สั่งแล้ว (${activeOrders.length} บิล)` : "โต๊ะว่าง"}
          </span>
        </div>
        ${itemsPreviewHtml}
        <div class="table-card-foot">
          <span style="font-size:0.78rem;color:var(--text-muted);">${totalDishes > 0 ? `${totalDishes} จาน (${activeOrders.length} บิล)` : "พร้อมรับลูกค้า"}</span>
          <span style="color:var(--brand);">${totalAmount > 0 ? `${totalAmount.toLocaleString("th-TH")} ฿` : "-"}</span>
        </div>
      </button>
    `;
  }

  if (rendered === 0) {
    html = `<div class="empty-state" style="grid-column:1/-1;">ยังไม่มีโต๊ะที่มีออเดอร์ค้างอยู่</div>`;
  }

  grid.innerHTML = html;

  grid.querySelectorAll("[data-open-table]").forEach((card) => {
    card.addEventListener("click", () => {
      const tbl = card.dataset.openTable;
      adminState.openTableNo = tbl;
      renderTableDetailModal(tbl);
      openModal("tableDetailModal");
    });
  });
}

function renderTableDetailModal(tableNo) {
  const activeOrders = getActiveOrdersForTable(tableNo);
  const label = formatTableLabel(tableNo);
  const totalAmount = activeOrders.reduce((s, o) => s + Number(o.total_price || 0), 0);

  qs("#tableDetailTitle").textContent = `🪑 ${label}`;
  qs("#tableDetailSub").textContent =
    activeOrders.length > 0
      ? `มี ${activeOrders.length} บิลที่สั่ง • ยอดรวม ${totalAmount > 0 ? totalAmount.toLocaleString("th-TH") + " ฿" : "ราคาหน้าร้าน"}`
      : "โต๊ะนี้ว่างอยู่ ยังไม่มีรายการอาหาร";

  const body = qs("#tableDetailBody");
  const footer = qs("#tableDetailFooter");

  if (activeOrders.length === 0) {
    body.innerHTML = `
      <div class="empty-state">
        <div style="font-size:2.4rem;margin-bottom:6px;">🪑</div>
        <div><strong>${escapeHtml(label)}</strong> ยังไม่มีออเดอร์ที่สั่งเข้ามา</div>
        <div style="margin-top:12px;">
          <a href="./index.html?table=${encodeURIComponent(tableNo)}" target="_blank" class="btn-secondary" style="text-decoration:none;display:inline-block;">
            📱 เปิดหน้าสั่งอาหารของ ${escapeHtml(label)}
          </a>
        </div>
      </div>
    `;
    footer.innerHTML = `<button class="btn-secondary" style="margin-left:auto;" data-close-tbl>ปิดหน้าต่าง</button>`;
    footer.querySelector("[data-close-tbl]").addEventListener("click", () => closeModal("tableDetailModal"));
    return;
  }

  body.innerHTML = activeOrders
    .map((o) => {
      const itemsHtml = (o.items || [])
        .map((it) => {
          const meta = [];
          if (it.variant_label) meta.push(it.variant_label);
          if (it.options_text) meta.push(it.options_text);
          if (it.note) meta.push(`📝 ${it.note}`);
          return `
            <li>
              <div>
                <strong>${it.quantity}x ${escapeHtml(it.item_name)}</strong>
                ${meta.length ? `<div style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(meta.join(" • "))}</div>` : ""}
              </div>
              <div style="white-space:nowrap;font-weight:600;">
                ${it.unit_price > 0 ? `${(it.unit_price * it.quantity).toLocaleString("th-TH")} ฿` : "-"}
              </div>
            </li>
          `;
        })
        .join("");

      return `
        <div class="kitchen-order-card is-pending" style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <strong>บิล #${o.order_no || o.id}</strong>
              <span style="font-size:0.8rem;color:var(--text-muted);margin-left:8px;">เวลา ${escapeHtml((o.created_at || "").slice(11, 16))} น.</span>
            </div>
            <span class="status-pill status-pending">สั่งอาหารแล้ว</span>
          </div>
          <ul class="kitchen-order-items">${itemsHtml}</ul>
          ${o.note ? `<div style="font-size:0.84rem;background:var(--warning-soft);color:var(--warning);padding:6px 10px;border-radius:8px;">📝 หมายเหตุโต๊ะ: ${escapeHtml(o.note)}</div>` : ""}
          <div class="order-actions">
            <button class="btn-sm" style="background:var(--accent);color:#fff;" data-tbl-speak="${escapeHtml(o.id)}">🔊 อ่านเสียงบิลนี้</button>
            <button class="btn-sm" style="background:var(--danger-soft);color:var(--danger);" data-tbl-cancel="${escapeHtml(o.id)}">ยกเลิกบิลนี้</button>
          </div>
        </div>
      `;
    })
    .join("");

  body.querySelectorAll("[data-tbl-speak]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ord = activeOrders.find((o) => String(o.id) === String(btn.dataset.tblSpeak));
      if (ord) speakThai(buildOrderSpeechText(ord, false), true);
    });
  });

  body.querySelectorAll("[data-tbl-cancel]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("ต้องการยกเลิกบิลนี้ใช่หรือไม่?")) return;
      await RestaurantDB.setOrderStatus(btn.dataset.tblCancel, "cancelled");
      showToast("ยกเลิกบิลเรียบร้อย", "error");
    });
  });

  footer.innerHTML = `
    <div style="font-size:1.05rem;font-weight:800;">
      รวมทั้งโต๊ะ: <span style="color:var(--brand);">${totalAmount > 0 ? `${totalAmount.toLocaleString("th-TH")} ฿` : "ตามราคาหน้าร้าน"}</span>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;">
      <button class="btn-secondary" id="speakAllTableBtn" style="background:#fffbeb;color:#b45309;border-color:#fcd34d;">
        🔊 อ่านเมนูทั้งหมดของโต๊ะนี้
      </button>
      <button class="btn-primary" id="checkoutTableBtn" style="width:auto;padding:10px 18px;background:#15803d;">
        💵 จ่ายเงินแล้ว / เคลียร์บิล (${escapeHtml(label)})
      </button>
    </div>
  `;

  footer.querySelector("#speakAllTableBtn").addEventListener("click", () => {
    speakTableAllOrders(tableNo, activeOrders);
  });

  footer.querySelector("#checkoutTableBtn").addEventListener("click", async () => {
    if (!confirm(`ยืนยันจ่ายเงินและเคลียร์บิลทั้งหมดของ ${label} (ยอดรวม ${totalAmount.toLocaleString("th-TH")} ฿) ใช่หรือไม่?`)) return;
    await RestaurantDB.checkoutTable(tableNo);
    showToast(`เคลียร์บิล ${label} เรียบร้อย (โต๊ะว่างแล้ว) ✅`, "success");
    closeModal("tableDetailModal");
  });
}

// ---------- Orders By Time ----------
function populateTableFilterSelect() {
  const sel = qs("#orderTableFilter");
  let html = `<option value="all">ทุกโต๊ะ (โต๊ะ 1–${TOTAL_TABLES})</option>`;
  for (let i = 1; i <= TOTAL_TABLES; i++) html += `<option value="${i}">โต๊ะ ${i}</option>`;
  sel.innerHTML = html;
}

function renderOrders() {
  const grid = qs("#ordersGrid");
  const statusFilter = qs("#orderStatusFilter").value;
  const tableFilter = qs("#orderTableFilter").value;

  let filtered = adminState.allOrders;
  if (statusFilter === "active") {
    filtered = filtered.filter((o) => ["pending", "preparing", "served"].includes(o.status));
  } else if (statusFilter !== "all") {
    filtered = filtered.filter((o) => o.status === statusFilter);
  }
  if (tableFilter !== "all") {
    filtered = filtered.filter((o) => String(o.table_no) === String(tableFilter));
  }

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">ยังไม่มีรายการตามเงื่อนไขที่เลือก</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((o) => {
      const st = STATUS_MAP[o.status] || { text: o.status, cls: "" };
      const isActive = ["pending", "preparing", "served"].includes(o.status);
      const tableText = formatTableLabel(o.table_no);
      const itemsHtml = (o.items || [])
        .map((it) => {
          const meta = [];
          if (it.variant_label) meta.push(it.variant_label);
          if (it.options_text) meta.push(it.options_text);
          if (it.note) meta.push(`📝 ${it.note}`);
          return `
            <li>
              <div>
                <strong>${it.quantity}x ${escapeHtml(it.item_name)}</strong>
                ${meta.length ? `<div style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(meta.join(" • "))}</div>` : ""}
              </div>
              <div style="white-space:nowrap;font-weight:600;">
                ${it.unit_price > 0 ? `${(it.unit_price * it.quantity).toLocaleString("th-TH")} ฿` : "-"}
              </div>
            </li>
          `;
        })
        .join("");

      return `
        <article class="kitchen-order-card ${isActive ? "is-pending" : ""}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <span style="font-size:1.15rem;font-weight:800;color:var(--brand);">🪑 ${escapeHtml(tableText)}</span>
              <span style="font-size:0.8rem;color:var(--text-muted);margin-left:8px;">#${o.order_no || o.id} • ${escapeHtml((o.created_at || "").slice(11, 16))} น.</span>
            </div>
            <span class="status-pill ${st.cls}">${st.text}</span>
          </div>
          <ul class="kitchen-order-items">${itemsHtml}</ul>
          ${o.note ? `<div style="font-size:0.84rem;background:var(--warning-soft);color:var(--warning);padding:6px 10px;border-radius:8px;">📝 หมายเหตุโต๊ะ: ${escapeHtml(o.note)}</div>` : ""}
          <div style="display:flex;justify-content:space-between;align-items:center;font-weight:700;">
            <span>ยอดรวม</span>
            <span style="color:var(--brand);font-size:1.05rem;">${o.total_price > 0 ? `${o.total_price.toLocaleString("th-TH")} ฿` : "ราคาหน้าร้าน"}</span>
          </div>
          <div class="order-actions">
            <button class="btn-sm" style="background:var(--accent);color:#fff;" data-ord-speak="${escapeHtml(o.id)}">🔊 อ่านเสียง</button>
            ${isActive ? `<button class="btn-sm" style="background:var(--success);color:#fff;" data-ord="${escapeHtml(o.id)}" data-st="paid">💵 จ่ายเงิน / เคลียร์บิล</button>` : ""}
            ${isActive ? `<button class="btn-sm" style="background:var(--danger-soft);color:var(--danger);" data-ord="${escapeHtml(o.id)}" data-st="cancelled">ยกเลิก</button>` : ""}
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-ord-speak]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ord = adminState.allOrders.find((o) => String(o.id) === String(btn.dataset.ordSpeak));
      if (ord) speakThai(buildOrderSpeechText(ord, false), true);
    });
  });

  grid.querySelectorAll("[data-ord]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await RestaurantDB.setOrderStatus(btn.dataset.ord, btn.dataset.st);
      showToast(btn.dataset.st === "paid" ? "เคลียร์บิลเรียบร้อย ✅" : "ยกเลิกบิลเรียบร้อย", btn.dataset.st === "paid" ? "success" : "error");
    });
  });
}

// ---------- Stock & Menu ----------
function populateCategorySelects() {
  const filterSel = qs("#stockCatFilter");
  const prev = filterSel.value;
  filterSel.innerHTML =
    `<option value="all">ทุกหมวดหมู่ (${adminState.categories.length})</option>` +
    adminState.categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`).join("");
  if (prev) filterSel.value = prev;

  qs("#editItemCat").innerHTML = adminState.categories
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`)
    .join("");
}

function renderStockList() {
  const container = qs("#stockContainer");
  const q = qs("#stockSearch").value.trim().toLowerCase();
  const catFilter = qs("#stockCatFilter").value;
  const availFilter = qs("#stockAvailFilter").value;

  let html = "";
  let totalShown = 0;

  for (const cat of adminState.categories) {
    if (catFilter !== "all" && String(cat.id) !== catFilter) continue;
    let items = adminState.items.filter((i) => i.category_id === cat.id);
    if (q) items = items.filter((i) => i.name.toLowerCase().includes(q) || (i.description || "").toLowerCase().includes(q));
    if (availFilter === "soldout") items = items.filter((i) => !i.is_available);
    else if (availFilter === "available") items = items.filter((i) => i.is_available);
    if (items.length === 0) continue;

    totalShown += items.length;
    const soldCount = items.filter((i) => !i.is_available).length;

    html += `
      <div class="stock-cat-block">
        <div class="stock-cat-head">
          <span>${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}</span>
          <span style="font-size:0.82rem;color:var(--text-muted);">
            ${items.length} รายการ${soldCount ? ` • <span style="color:var(--danger);">หมด ${soldCount}</span>` : ""}
          </span>
        </div>
        <div>
          ${items
            .map((it) => {
              const priceLabel = it.price > 0 ? `${it.price} ฿` : "ราคาหน้าร้าน";
              return `
                <div class="stock-row ${it.is_available ? "" : "is-soldout"}">
                  <div style="flex:1;min-width:0;">
                    <div style="font-weight:600;font-size:0.95rem;${it.is_available ? "" : "text-decoration:line-through;color:var(--text-muted);"}">
                      ${escapeHtml(it.name)}
                      ${it.is_recommended ? `<span class="badge-rec" style="margin-left:4px;">แนะนำ</span>` : ""}
                    </div>
                    <div style="font-size:0.8rem;color:var(--text-muted);">
                      ${priceLabel}${it.variants?.length ? ` (${it.variants.map((v) => v.label + (v.price ? " " + v.price : "")).join(" / ")})` : ""}
                    </div>
                  </div>
                  <div class="toggle-wrap">
                    <button class="btn-secondary" style="padding:6px 10px;font-size:0.8rem;" data-edit-item="${escapeHtml(it.id)}">✏️ แก้ไข</button>
                    <button class="stock-toggle-btn ${it.is_available ? "available" : "soldout"}" data-toggle-avail="${escapeHtml(it.id)}" data-curr="${it.is_available ? "1" : "0"}">
                      ${it.is_available ? "✅ พร้อมขาย" : "❌ หมด"}
                    </button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  if (totalShown === 0) html = `<div class="empty-state">ไม่พบเมนูตามเงื่อนไขที่เลือก</div>`;
  container.innerHTML = html;

  container.querySelectorAll("[data-toggle-avail]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nextAvail = btn.dataset.curr !== "1";
      btn.disabled = true;
      await RestaurantDB.setItemAvailability(btn.dataset.toggleAvail, nextAvail);
      showToast(nextAvail ? "เปิดขายเมนูนี้แล้ว ✅" : "ตั้งค่าเป็น 'หมด' เรียบร้อย ❌", nextAvail ? "success" : "error");
    });
  });

  container.querySelectorAll("[data-edit-item]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = adminState.items.find((i) => i.id === btn.dataset.editItem);
      if (item) openEditMenuModal(item);
    });
  });
}

function openAddMenuModal() {
  qs("#menuEditTitle").textContent = "➕ เพิ่มเมนูใหม่";
  qs("#editItemId").value = "";
  qs("#editItemName").value = "";
  qs("#editItemPrice").value = "0";
  qs("#editItemDesc").value = "";
  qs("#editItemRec").checked = false;
  qs("#editItemAvail").checked = true;
  qs("#deleteMenuBtn").style.display = "none";
  openModal("menuEditModal");
}

function openEditMenuModal(item) {
  qs("#menuEditTitle").textContent = "✏️ แก้ไขเมนูอาหาร";
  qs("#editItemId").value = item.id;
  qs("#editItemName").value = item.name;
  qs("#editItemCat").value = item.category_id;
  qs("#editItemPrice").value = item.price;
  qs("#editItemDesc").value = item.description || "";
  qs("#editItemRec").checked = !!item.is_recommended;
  qs("#editItemAvail").checked = !!item.is_available;
  qs("#deleteMenuBtn").style.display = "inline-block";
  openModal("menuEditModal");
}

async function saveMenuItem() {
  const id = qs("#editItemId").value;
  const payload = {
    id: id || undefined,
    name: qs("#editItemName").value.trim(),
    category_id: qs("#editItemCat").value,
    price: Number(qs("#editItemPrice").value || 0),
    description: qs("#editItemDesc").value.trim(),
    is_recommended: qs("#editItemRec").checked,
    is_available: qs("#editItemAvail").checked,
  };
  if (!payload.name) return showToast("กรุณากรอกชื่อเมนูอาหาร", "error");
  await RestaurantDB.saveMenuItem(payload);
  closeModal("menuEditModal");
  showToast(id ? "แก้ไขเมนูเรียบร้อย" : "เพิ่มเมนูใหม่เรียบร้อย", "success");
}

async function deleteMenuItem() {
  const id = qs("#editItemId").value;
  if (!id || !confirm("ต้องการลบเมนูนี้ออกจากระบบใช่หรือไม่?")) return;
  await RestaurantDB.deleteMenuItem(id);
  closeModal("menuEditModal");
  showToast("ลบเมนูเรียบร้อย", "success");
}

function startAdminSubscriptions() {
  if (adminState.subscriptionsStarted) return;
  adminState.subscriptionsStarted = true;

  RestaurantDB.subscribeMenu((data) => {
    adminState.categories = data.categories || [];
    adminState.items = data.items || [];
    qs("#statAvail").textContent = data.stats?.available ?? 0;
    qs("#statSoldOut").textContent = data.stats?.sold_out ?? 0;
    populateCategorySelects();
    renderStockList();
  });

  RestaurantDB.subscribeOrders((allOrders) => {
    const maxTs = allOrders.reduce((m, o) => Math.max(m, Number(o.created_ts || o.order_no || 0)), 0);
    if (adminState.initializedOrders && maxTs > adminState.lastOrderTs) {
      const newOrders = allOrders
        .filter((o) => Number(o.created_ts || o.order_no || 0) > adminState.lastOrderTs)
        .sort((a, b) => Number(a.created_ts || 0) - Number(b.created_ts || 0));
      for (const ord of newOrders) {
        const tbl = formatTableLabel(ord.table_no);
        showToast(`🔔 ${tbl} สั่งอาหารเข้ามาใหม่!`, "success");
        announceNewOrder(ord);
      }
    }
    adminState.lastOrderTs = Math.max(adminState.lastOrderTs, maxTs);
    adminState.initializedOrders = true;

    adminState.allOrders = allOrders;
    const activeAll = allOrders.filter((o) => ["pending", "preparing", "served"].includes(o.status));
    const activeTableSet = new Set(activeAll.map((o) => String(o.table_no)));
    qs("#statActiveTables").textContent = `${activeTableSet.size} / ${TOTAL_TABLES}`;
    qs("#statActiveOrders").textContent = activeAll.length;

    renderTablesGrid();
    renderOrders();
    if (adminState.openTableNo !== null && qs("#tableDetailModal").classList.contains("open")) {
      renderTableDetailModal(adminState.openTableNo);
    }
  });
}

// ---------- Init ----------
document.addEventListener("DOMContentLoaded", () => {
  if (RestaurantDB.isDemoMode) qs("#demoBanner").style.display = "block";
  populateTableFilterSelect();

  // Auth Gate
  RestaurantDB.onAuthStateChanged((user) => {
    if (user) {
      qs("#adminLoginScreen").style.display = "none";
      qs("#adminAppWrap").style.display = "block";
      startAdminSubscriptions();
    } else {
      qs("#adminAppWrap").style.display = "none";
      qs("#adminLoginScreen").style.display = "flex";
    }
  });

  qs("#adminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = qs("#loginEmail").value.trim();
    const pass = qs("#loginPassword").value;
    const errEl = qs("#loginErrorMsg");
    const btn = qs("#loginSubmitBtn");
    errEl.style.display = "none";
    btn.disabled = true;
    btn.textContent = "กำลังตรวจสอบ...";
    try {
      await RestaurantDB.signIn(email, pass);
      qs("#loginPassword").value = "";
    } catch (err) {
      errEl.textContent = "อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาลองใหม่";
      errEl.style.display = "block";
    } finally {
      btn.disabled = false;
      btn.textContent = "เข้าสู่ระบบหลังร้าน";
    }
  });

  qs("#logoutBtn").addEventListener("click", async () => {
    if (!confirm("ต้องการออกจากระบบหลังร้านใช่หรือไม่?")) return;
    await RestaurantDB.signOut();
    window.location.reload();
  });

  qsa(".admin-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      qsa(".admin-tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.tab;
      qs("#tabTables").style.display = tab === "tables" ? "block" : "none";
      qs("#tabOrders").style.display = tab === "orders" ? "block" : "none";
      qs("#tabStock").style.display = tab === "stock" ? "block" : "none";
    });
  });

  qs("#onlyActiveTablesChk").addEventListener("change", renderTablesGrid);
  qs("#orderTableFilter").addEventListener("change", renderOrders);
  qs("#orderStatusFilter").addEventListener("change", renderOrders);
  qs("#stockSearch").addEventListener("input", renderStockList);
  qs("#stockCatFilter").addEventListener("change", renderStockList);
  qs("#stockAvailFilter").addEventListener("change", renderStockList);

  qs("#testVoiceBtn").addEventListener("click", () => {
    playDing();
    setTimeout(() => {
      speakThai("ทดสอบเสียงรับออเดอร์ครับ ... ออเดอร์โต๊ะ 1, รายการที่ 1, ตำปูปลาร้า 1 ที่, เผ็ดน้อย ... รายการที่ 2, ไข่ดาว 2 ที่", true);
    }, 450);
  });

  qs("#soundToggleBtn").addEventListener("click", () => {
    adminState.soundEnabled = !adminState.soundEnabled;
    qs("#soundToggleBtn").textContent = adminState.soundEnabled ? "🔔 เสียงอ่านอัตโนมัติ: เปิด" : "🔕 เสียงอ่านอัตโนมัติ: ปิด";
    if (adminState.soundEnabled) {
      playDing();
      setTimeout(() => speakThai("เปิดเสียงอ่านออเดอร์อัตโนมัติแล้วครับ", true), 420);
    } else if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  });

  qsa("[data-close]").forEach((btn) => btn.addEventListener("click", () => closeModal(btn.dataset.close)));
  qsa(".modal-backdrop").forEach((bg) => {
    bg.addEventListener("click", (e) => { if (e.target === bg) closeModal(bg.id); });
  });
  qs("#openAddMenuBtn").addEventListener("click", openAddMenuModal);
  qs("#saveMenuBtn").addEventListener("click", saveMenuItem);
  qs("#deleteMenuBtn").addEventListener("click", deleteMenuItem);
});
