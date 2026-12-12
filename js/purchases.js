import { friendlyErrorMessage } from "./supabase.js";
import { openAddInstrumentModal } from "./instruments.js";
import {
  escapeHtml,
  todayISO,
  getYearMonthFromDate,
  formatMonthYear,
  formatDate,
  formatCurrency,
  generateIdempotencyKey,
  showToast,
  showConfirm,
  openModal,
  setButtonLoading,
  refreshIcons,
} from "./utilities.js";

export async function renderPurchases(container, ctx) {
  let activeInstruments = await ctx.loadInstruments({ activeOnly: true });
  let dealers = await ctx.loadDealers();
  let currentStockMap = new Map();
  let idempotencyKey = generateIdempotencyKey();

  // Filter states for Purchase History
  const now = new Date();
  let filterSearch = "";
  let filterDate = "";
  let filterMonth = "";
  let filterDealer = "";
  let filterInstrument = "";

  async function refreshStockMap(dateStr) {
    const { year, month } = getYearMonthFromDate(dateStr);
    const inv = await ctx.loadMonthlyInventory(year, month);
    currentStockMap = new Map(inv.map((r) => [r.instrument_id, r.closing_stock]));
  }

  let purchaseLines = [{ instrument_id: "", quantity: "", unit_price: "" }];

  await refreshStockMap(todayISO());

  async function renderShell() {
    container.innerHTML = `
      <div class="page-header-bar">
        <div>
          <h2>Purchase Stock (Brought Stock)</h2>
          <p class="page-subtitle">Record weighing scales purchased from dealers and update stock automatically</p>
        </div>
      </div>

      <div class="card" style="margin-bottom: 22px;">
        <div class="card-header">
          <h3 class="card-title"><i data-lucide="package-plus"></i> New Stock Purchase</h3>
          <span id="purchase-period-badge" class="badge badge-violet">${escapeHtml(formatMonthYear(now.getFullYear(), now.getMonth() + 1))}</span>
        </div>

        <form id="purchase-form" class="form-stack">
          <div class="form-grid-3">
            <div class="form-group">
              <label for="pur-date">Purchase Date <span class="required-star">*</span></label>
              <input id="pur-date" type="date" class="form-control" value="${todayISO()}" required />
            </div>

            <div class="form-group">
              <label for="pur-dealer-select">Dealer <span class="required-star">*</span></label>
              <select id="pur-dealer-select" class="form-control">
                <option value="">-- Type New Dealer Below --</option>
                ${dealers.map((d) => `<option value="${d.id}">${escapeHtml(d.name)}${d.business_name ? ` (${escapeHtml(d.business_name)})` : ""}</option>`).join("")}
              </select>
            </div>

            <div class="form-group" id="pur-dealer-name-group">
              <label for="pur-dealer-name">Dealer Name <span class="required-star">*</span></label>
              <input id="pur-dealer-name" type="text" class="form-control" placeholder="Enter dealer name" required />
            </div>

            <div class="form-group">
              <label for="pur-invoice">Invoice Number (optional)</label>
              <input id="pur-invoice" type="text" class="form-control" placeholder="e.g., INV-402" />
            </div>

            <div class="form-group span-2-desktop">
              <label for="pur-notes">Notes (optional)</label>
              <input id="pur-notes" type="text" class="form-control" placeholder="Transport or payment notes..." />
            </div>
          </div>

          <div class="line-items-container" id="purchase-lines-list"></div>

          <div class="form-actions-bar">
            <div class="form-actions-left">
              <button type="button" class="btn btn-cream" id="add-purchase-line-btn">
                <i data-lucide="plus"></i> Add Another Instrument
              </button>
              <button type="button" class="btn btn-outline" id="quick-new-inst-btn">
                <i data-lucide="scale"></i> + Add New Instrument
              </button>
            </div>

            <button type="submit" class="btn btn-primary btn-lg full-width-mobile" id="save-purchase-btn">
              <i data-lucide="check-circle-2"></i> Save Purchase &amp; Update Stock
            </button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title"><i data-lucide="history"></i> Purchase History</h3>
        </div>
        <div class="table-toolbar">
          <div class="table-filters">
            <input type="search" id="pur-filter-search" class="form-control" placeholder="Search dealer, invoice, ref..." value="${escapeHtml(filterSearch)}" />
            <input type="date" id="pur-filter-date" class="form-control" value="${escapeHtml(filterDate)}" title="Filter by exact date" />
            <input type="month" id="pur-filter-month" class="form-control" value="${escapeHtml(filterMonth)}" title="Filter by month" />
            <select id="pur-filter-dealer" class="form-control">
              <option value="">All Dealers</option>
              ${dealers.map((d) => `<option value="${escapeHtml(d.name)}" ${filterDealer === d.name ? "selected" : ""}>${escapeHtml(d.name)}</option>`).join("")}
            </select>
            <select id="pur-filter-inst" class="form-control">
              <option value="">All Instruments</option>
              ${activeInstruments.map((i) => `<option value="${i.id}" ${filterInstrument === i.id ? "selected" : ""}>${escapeHtml(i.name)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div id="purchase-history-table-wrap"></div>
      </div>
    `;

    renderPurchaseLines();
    bindFormEvents();
    await loadPurchaseHistory();
    refreshIcons(container);
  }

  function renderPurchaseLines() {
    const list = container.querySelector("#purchase-lines-list");
    list.innerHTML = purchaseLines.map((line, idx) => {
      const avail = line.instrument_id ? (currentStockMap.get(line.instrument_id) ?? 0) : null;
      return `
        <div class="line-item-card" data-line-idx="${idx}">
          <div class="line-item-header">
            <span class="line-item-title">Instrument #${idx + 1}</span>
            ${purchaseLines.length > 1 ? `<button type="button" class="btn btn-outline btn-sm" data-remove-line="${idx}">Remove</button>` : ""}
          </div>
          <div class="form-grid-3">
            <div class="form-group">
              <label>Instrument Name <span class="required-star">*</span></label>
              <select class="form-control line-inst-select" data-idx="${idx}" required>
                <option value="">-- Select Instrument --</option>
                ${activeInstruments.map((i) => `<option value="${i.id}" ${line.instrument_id === i.id ? "selected" : ""}>${escapeHtml(i.name)}</option>`).join("")}
              </select>
            </div>
            <div class="form-group">
              <label>Purchase Quantity <span class="required-star">*</span></label>
              <input type="number" min="1" step="1" class="form-control line-qty-input" data-idx="${idx}" value="${escapeHtml(line.quantity)}" placeholder="Enter qty" required />
            </div>
            <div class="form-group">
              <label>Purchase Price / Unit (optional)</label>
              <input type="number" min="0" step="0.01" class="form-control line-price-input" data-idx="${idx}" value="${escapeHtml(line.unit_price)}" placeholder="₹ per scale" />
            </div>
          </div>
          ${avail !== null ? `
            <div class="stock-info-banner stock-ok" style="margin-top:10px; padding:10px 14px;">
              <strong>Current Available Stock:</strong> ${avail} unit(s)
              ${Number(line.quantity) > 0 ? ` &rarr; <strong>After Purchase:</strong> ${avail + Number(line.quantity)} unit(s)` : ""}
            </div>
          ` : ""}
        </div>
      `;
    }).join("");

    list.querySelectorAll(".line-inst-select").forEach((sel) => {
      sel.addEventListener("change", (e) => {
        purchaseLines[Number(e.target.dataset.idx)].instrument_id = e.target.value;
        renderPurchaseLines();
      });
    });

    list.querySelectorAll(".line-qty-input").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        purchaseLines[Number(e.target.dataset.idx)].quantity = e.target.value;
      });
    });

    list.querySelectorAll(".line-price-input").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        purchaseLines[Number(e.target.dataset.idx)].unit_price = e.target.value;
      });
    });

    list.querySelectorAll("[data-remove-line]").forEach((btn) => {
      btn.addEventListener("click", () => {
        purchaseLines.splice(Number(btn.dataset.removeLine), 1);
        renderPurchaseLines();
      });
    });
  }

  function bindFormEvents() {
    const dateInput = container.querySelector("#pur-date");
    const periodBadge = container.querySelector("#purchase-period-badge");
    const dealerSelect = container.querySelector("#pur-dealer-select");
    const dealerNameInput = container.querySelector("#pur-dealer-name");

    dateInput.addEventListener("change", async () => {
      const { year, month } = getYearMonthFromDate(dateInput.value);
      periodBadge.textContent = formatMonthYear(year, month);
      await refreshStockMap(dateInput.value);
      renderPurchaseLines();
    });

    dealerSelect.addEventListener("change", () => {
      const selected = dealers.find((d) => d.id === dealerSelect.value);
      if (selected) {
        dealerNameInput.value = selected.name;
      }
    });

    container.querySelector("#add-purchase-line-btn").addEventListener("click", () => {
      purchaseLines.push({ instrument_id: "", quantity: "", unit_price: "" });
      renderPurchaseLines();
    });

    container.querySelector("#quick-new-inst-btn").addEventListener("click", () => {
      openAddInstrumentModal(ctx, async (newInst) => {
        activeInstruments = await ctx.loadInstruments({ activeOnly: true });
        // Automatically select the new instrument in the first empty line or add a line
        const emptyLine = purchaseLines.find((l) => !l.instrument_id);
        if (emptyLine) {
          emptyLine.instrument_id = newInst.id;
        } else {
          purchaseLines.push({ instrument_id: newInst.id, quantity: "", unit_price: "" });
        }
        await refreshStockMap(dateInput.value);
        renderShell();
      });
    });

    const form = container.querySelector("#purchase-form");
    const saveBtn = container.querySelector("#save-purchase-btn");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const purchaseDate = dateInput.value;
      const dealerId = dealerSelect.value || null;
      const dealerName = dealerNameInput.value.trim();
      const invoiceNumber = container.querySelector("#pur-invoice").value.trim();
      const notes = container.querySelector("#pur-notes").value.trim();

      if (!purchaseDate) {
        showToast("Please select a valid purchase date.", "error");
        return;
      }
      if (!dealerName) {
        showToast("Please enter or select a dealer name.", "error");
        return;
      }

      const cleanedItems = [];
      for (const line of purchaseLines) {
        const qty = Number(line.quantity);
        if (!line.instrument_id) {
          showToast("Please select an instrument for every line.", "error");
          return;
        }
        if (!Number.isInteger(qty) || qty <= 0) {
          showToast("Please enter a valid quantity greater than zero.", "error");
          return;
        }
        if (line.unit_price !== "" && Number(line.unit_price) < 0) {
          showToast("Purchase price cannot be negative.", "error");
          return;
        }
        cleanedItems.push({
          instrument_id: line.instrument_id,
          quantity: qty,
          unit_price: line.unit_price === "" ? null : Number(line.unit_price),
        });
      }

      const restore = setButtonLoading(saveBtn, "Saving Purchase...");
      try {
        const { error } = await ctx.sb.rpc("create_purchase_tx", {
          p_purchase_date: purchaseDate,
          p_dealer_id: dealerId,
          p_dealer_name: dealerName,
          p_invoice_number: invoiceNumber,
          p_notes: notes,
          p_idempotency_key: idempotencyKey,
          p_items: cleanedItems,
        });
        if (error) throw error;

        showToast("Purchase saved successfully and stock updated!", "success");
        idempotencyKey = generateIdempotencyKey();
        purchaseLines = [{ instrument_id: "", quantity: "", unit_price: "" }];
        dealers = await ctx.loadDealers();
        await refreshStockMap(purchaseDate);
        await renderShell();
      } catch (err) {
        showToast(friendlyErrorMessage(err, "Could not save purchase. Please try again."), "error");
        restore();
      }
    });

    // History filters
    container.querySelector("#pur-filter-search").addEventListener("input", (e) => {
      filterSearch = e.target.value;
      loadPurchaseHistory();
    });
    container.querySelector("#pur-filter-date").addEventListener("change", (e) => {
      filterDate = e.target.value;
      loadPurchaseHistory();
    });
    container.querySelector("#pur-filter-month").addEventListener("change", (e) => {
      filterMonth = e.target.value;
      loadPurchaseHistory();
    });
    container.querySelector("#pur-filter-dealer").addEventListener("change", (e) => {
      filterDealer = e.target.value;
      loadPurchaseHistory();
    });
    container.querySelector("#pur-filter-inst").addEventListener("change", (e) => {
      filterInstrument = e.target.value;
      loadPurchaseHistory();
    });
  }

  async function loadPurchaseHistory() {
    const wrap = container.querySelector("#purchase-history-table-wrap");
    let query = ctx.sb
      .from("purchases")
      .select("*, purchase_items(id, instrument_id, quantity, unit_price, is_active, instruments(name))")
      .eq("is_archived", false)
      .order("purchase_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100);

    if (filterDate) query = query.eq("purchase_date", filterDate);
    if (filterMonth) {
      const [y, m] = filterMonth.split("-").map(Number);
      const last = new Date(y, m, 0).getDate();
      query = query.gte("purchase_date", `${filterMonth}-01`).lte("purchase_date", `${filterMonth}-${String(last).padStart(2, "0")}`);
    }
    if (filterDealer) query = query.eq("dealer_name", filterDealer);

    const { data, error } = await query;
    if (error) {
      wrap.innerHTML = `<div class="alert-box alert-danger">Could not load purchase history.</div>`;
      return;
    }

    const flatRows = [];
    (data || []).forEach((p) => {
      (p.purchase_items || []).filter((it) => it.is_active !== false).forEach((it) => {
        if (filterInstrument && it.instrument_id !== filterInstrument) return;
        const hay = `${p.dealer_name} ${p.invoice_number} ${p.reference_no} ${it.instruments?.name || ""}`.toLowerCase();
        if (filterSearch && !hay.includes(filterSearch.toLowerCase())) return;
        flatRows.push({ purchase: p, item: it });
      });
    });

    if (flatRows.length === 0) {
      wrap.innerHTML = `<div class="empty-state"><h4>No purchase records found</h4><p>Add a purchase above or adjust your filters.</p></div>`;
      return;
    }

    wrap.innerHTML = `
      <div class="table-responsive">
        <table class="data-table mobile-cards">
          <thead>
            <tr>
              <th>Purchase Date</th>
              <th>Instrument Name</th>
              <th class="num">Quantity</th>
              <th>Dealer Name</th>
              <th>Invoice No.</th>
              <th class="num">Purchase Price</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${flatRows.map(({ purchase: p, item: it }) => `
              <tr class="${p.status === "cancelled" ? "row-cancelled" : ""}">
                <td data-label="Purchase Date">${escapeHtml(formatDate(p.purchase_date))}<div class="mini-list-sub">${escapeHtml(p.reference_no)}</div></td>
                <td data-label="Instrument Name"><strong>${escapeHtml(it.instruments?.name || "Unknown")}</strong></td>
                <td data-label="Quantity" class="num"><span class="badge badge-info">+${it.quantity}</span></td>
                <td data-label="Dealer Name">${escapeHtml(p.dealer_name)}</td>
                <td data-label="Invoice No.">${escapeHtml(p.invoice_number || "-")}</td>
                <td data-label="Purchase Price" class="num">${escapeHtml(formatCurrency(it.unit_price))}</td>
                <td data-label="Actions" class="no-strike">
                  <div class="table-actions">
                    <button type="button" class="btn btn-cream btn-table" data-view-pur="${p.id}">View</button>
                    ${p.status === "valid" ? `
                      <button type="button" class="btn btn-outline btn-table" data-edit-pur="${p.id}">Edit</button>
                      <button type="button" class="btn btn-danger btn-table" data-cancel-pur="${p.id}">Cancel</button>
                    ` : `<span class="badge badge-danger">Cancelled</span>`}
                  </div>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    wrap.querySelectorAll("[data-view-pur]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = data.find((x) => x.id === btn.dataset.viewPur);
        if (p) openPurchaseDetailModal(p);
      });
    });

    wrap.querySelectorAll("[data-edit-pur]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = data.find((x) => x.id === btn.dataset.editPur);
        if (p) openEditPurchaseModal(ctx, p, activeInstruments, dealers, async () => {
          await refreshStockMap(container.querySelector("#pur-date").value);
          renderPurchaseLines();
          await loadPurchaseHistory();
        });
      });
    });

    wrap.querySelectorAll("[data-cancel-pur]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { confirmed, reason } = await showConfirm({
          title: "Cancel Purchase?",
          message: "Cancelling this purchase will reverse its stock addition and keep an audit record. Continue?",
          confirmText: "Yes, Cancel Purchase",
          danger: true,
          requireReason: true,
          reasonLabel: "Cancellation Reason (optional)",
        });
        if (!confirmed) return;
        try {
          const { error } = await ctx.sb.rpc("cancel_purchase_tx", {
            p_purchase_id: btn.dataset.cancelPur,
            p_reason: reason,
          });
          if (error) throw error;
          showToast("Purchase cancelled and stock recalculated.", "success");
          await refreshStockMap(container.querySelector("#pur-date").value);
          renderPurchaseLines();
          await loadPurchaseHistory();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Cannot cancel this purchase."), "error");
        }
      });
    });
  }

  await renderShell();
}

export function openPurchaseDetailModal(p) {
  openModal({
    title: `Purchase Details (${p.reference_no})`,
    size: "md",
    bodyHtml: `
      <div class="form-grid" style="margin-bottom:16px;">
        <div><strong>Date:</strong> ${escapeHtml(formatDate(p.purchase_date))}</div>
        <div><strong>Dealer:</strong> ${escapeHtml(p.dealer_name)}</div>
        <div><strong>Invoice No:</strong> ${escapeHtml(p.invoice_number || "-")}</div>
        <div><strong>Status:</strong> <span class="badge ${p.status === "cancelled" ? "badge-danger" : "badge-success"}">${escapeHtml(p.status)}</span></div>
        ${p.notes ? `<div class="full-span"><strong>Notes:</strong> ${escapeHtml(p.notes)}</div>` : ""}
        ${p.cancellation_reason ? `<div class="full-span"><strong>Cancellation Reason:</strong> ${escapeHtml(p.cancellation_reason)}</div>` : ""}
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr><th>Instrument</th><th class="num">Qty</th><th class="num">Unit Price</th><th class="num">Subtotal</th></tr>
          </thead>
          <tbody>
            ${(p.purchase_items || []).filter((it) => it.is_active !== false).map((it) => `
              <tr>
                <td>${escapeHtml(it.instruments?.name || "Unknown")}</td>
                <td class="num">${it.quantity}</td>
                <td class="num">${escapeHtml(formatCurrency(it.unit_price))}</td>
                <td class="num">${it.unit_price != null ? escapeHtml(formatCurrency(it.quantity * it.unit_price)) : "-"}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `,
  });
}

export function openEditPurchaseModal(ctx, p, allInstruments, dealers, onUpdated) {
  const editItems = (p.purchase_items || []).filter((it) => it.is_active !== false).map((it) => ({
    instrument_id: it.instrument_id,
    quantity: it.quantity,
    unit_price: it.unit_price ?? "",
  }));

  openModal({
    title: `Edit Purchase (${p.reference_no})`,
    size: "md",
    bodyHtml: `
      <form id="edit-purchase-form" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label>Purchase Date</label>
            <input type="date" id="ep-date" class="form-control" value="${escapeHtml(p.purchase_date)}" required />
          </div>
          <div class="form-group">
            <label>Dealer Name</label>
            <input type="text" id="ep-dealer" class="form-control" value="${escapeHtml(p.dealer_name)}" required />
          </div>
          <div class="form-group">
            <label>Invoice Number</label>
            <input type="text" id="ep-invoice" class="form-control" value="${escapeHtml(p.invoice_number || "")}" />
          </div>
          <div class="form-group">
            <label>Edit Reason (for audit trail)</label>
            <input type="text" id="ep-reason" class="form-control" placeholder="e.g., Corrected quantity" />
          </div>
        </div>
        <div id="ep-items-wrap" class="line-items-container"></div>
        <div class="form-group">
          <label>Notes</label>
          <input type="text" id="ep-notes" class="form-control" value="${escapeHtml(p.notes || "")}" />
        </div>
        <button type="submit" id="ep-save-btn" class="btn btn-primary btn-block">Save Changes &amp; Recalculate Stock</button>
      </form>
    `,
    onMount(el, close) {
      const wrap = el.querySelector("#ep-items-wrap");
      function renderRows() {
        wrap.innerHTML = editItems.map((it, idx) => `
          <div class="line-item-card">
            <div class="form-grid-3">
              <div class="form-group">
                <label>Instrument</label>
                <select class="form-control ep-inst" data-idx="${idx}">
                  ${allInstruments.map((i) => `<option value="${i.id}" ${i.id === it.instrument_id ? "selected" : ""}>${escapeHtml(i.name)}</option>`).join("")}
                </select>
              </div>
              <div class="form-group">
                <label>Quantity</label>
                <input type="number" min="1" class="form-control ep-qty" data-idx="${idx}" value="${it.quantity}" required />
              </div>
              <div class="form-group">
                <label>Unit Price</label>
                <input type="number" min="0" step="0.01" class="form-control ep-price" data-idx="${idx}" value="${escapeHtml(it.unit_price)}" />
              </div>
            </div>
          </div>
        `).join("");
        wrap.querySelectorAll(".ep-inst").forEach((s) => s.addEventListener("change", (e) => { editItems[Number(e.target.dataset.idx)].instrument_id = e.target.value; }));
        wrap.querySelectorAll(".ep-qty").forEach((s) => s.addEventListener("input", (e) => { editItems[Number(e.target.dataset.idx)].quantity = Number(e.target.value); }));
        wrap.querySelectorAll(".ep-price").forEach((s) => s.addEventListener("input", (e) => { editItems[Number(e.target.dataset.idx)].unit_price = e.target.value; }));
      }
      renderRows();

      el.querySelector("#edit-purchase-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = el.querySelector("#ep-save-btn");
        const restore = setButtonLoading(btn, "Updating...");
        try {
          const { error } = await ctx.sb.rpc("update_purchase_tx", {
            p_purchase_id: p.id,
            p_purchase_date: el.querySelector("#ep-date").value,
            p_dealer_id: null,
            p_dealer_name: el.querySelector("#ep-dealer").value.trim(),
            p_invoice_number: el.querySelector("#ep-invoice").value.trim(),
            p_notes: el.querySelector("#ep-notes").value.trim(),
            p_items: editItems.map((x) => ({
              instrument_id: x.instrument_id,
              quantity: Number(x.quantity),
              unit_price: x.unit_price === "" ? null : Number(x.unit_price),
            })),
            p_reason: el.querySelector("#ep-reason").value.trim(),
          });
          if (error) throw error;
          showToast("Purchase updated and stock recalculated!", "success");
          close();
          if (onUpdated) onUpdated();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Could not update purchase."), "error");
          restore();
        }
      });
    },
  });
}
