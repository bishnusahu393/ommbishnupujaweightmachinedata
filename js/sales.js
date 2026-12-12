import { friendlyErrorMessage } from "./supabase.js";
import {
  escapeHtml,
  todayISO,
  getYearMonthFromDate,
  formatMonthYear,
  formatDate,
  formatCurrency,
  generateIdempotencyKey,
  normalizeMobile,
  isValidMobile,
  showToast,
  showConfirm,
  openModal,
  setButtonLoading,
  refreshIcons,
} from "./utilities.js";

export async function renderSales(container, ctx) {
  let activeInstruments = await ctx.loadInstruments({ activeOnly: true });
  let customers = await ctx.loadCustomers();
  let shopTypes = await ctx.loadShopTypes();
  let stockInfoMap = new Map();
  let idempotencyKey = generateIdempotencyKey();

  let saleLines = [{ instrument_id: "", quantity: "", unit_price: "" }];

  // History filters
  let filterSearch = "";
  let filterInstrument = "";
  let filterDate = "";
  let filterShopType = "";

  async function refreshStockInfo(dateStr) {
    const { year, month } = getYearMonthFromDate(dateStr);
    const inv = await ctx.loadMonthlyInventory(year, month);
    stockInfoMap = new Map(inv.map((r) => [r.instrument_id, r]));
  }

  await refreshStockInfo(todayISO());

  async function renderShell() {
    const { year, month } = getYearMonthFromDate(todayISO());
    container.innerHTML = `
      <div class="page-header-bar">
        <div>
          <h2>New Sale &amp; Billing</h2>
          <p class="page-subtitle">Select instruments, check live available stock, save customer details, and print a receipt</p>
        </div>
      </div>

      <form id="sale-form">
        <!-- STEP 1: Sale Information -->
        <div class="step-card">
          <span class="step-badge">Step 1 &bull; Sale Information</span>
          <div class="form-grid-3">
            <div class="form-group">
              <label for="sale-date">Sale Date <span class="required-star">*</span></label>
              <input id="sale-date" type="date" class="form-control" value="${todayISO()}" required />
            </div>
            <div class="form-group">
              <label>Reporting Month &amp; Year</label>
              <input id="sale-month-display" type="text" class="form-control" value="${escapeHtml(formatMonthYear(year, month))}" readonly />
            </div>
            <div class="form-group">
              <label for="sale-customer-select">Previous Customer (optional)</label>
              <select id="sale-customer-select" class="form-control">
                <option value="">-- New or Search by Mobile Below --</option>
                ${customers.map((c) => `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(c.mobile)})</option>`).join("")}
              </select>
            </div>
          </div>
        </div>

        <!-- STEP 2 & 3: Instruments, Automatic Stock Info & Quantity -->
        <div class="step-card">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
            <span class="step-badge" style="margin-bottom:0;">Step 2 &amp; 3 &bull; Select Instrument, Check Stock &amp; Enter Quantity</span>
            <button type="button" class="btn btn-cream btn-sm" id="add-sale-line-btn">
              <i data-lucide="plus"></i> Add Another Instrument
            </button>
          </div>
          <div id="sale-lines-container" class="line-items-container"></div>
        </div>

        <!-- STEP 4: Customer Information -->
        <div class="step-card">
          <span class="step-badge">Step 4 &bull; Customer Information</span>
          <div class="form-grid">
            <div class="form-group">
              <label for="sale-cust-mobile">Mobile Number <span class="required-star">*</span></label>
              <input id="sale-cust-mobile" type="tel" class="form-control" placeholder="10-digit mobile number" required />
              <small id="customer-match-hint" style="color: var(--emerald); font-weight:600; display:none;"></small>
            </div>
            <div class="form-group">
              <label for="sale-cust-name">Customer Name <span class="required-star">*</span></label>
              <input id="sale-cust-name" type="text" class="form-control" placeholder="Customer full name" required />
            </div>
            <div class="form-group">
              <label for="sale-shop-type">Shop / Business Type <span class="required-star">*</span></label>
              <div style="display:flex; gap:8px;">
                <select id="sale-shop-type" class="form-control" required>
                  ${shopTypes.map((st) => `<option value="${escapeHtml(st.name)}">${escapeHtml(st.name)}</option>`).join("")}
                </select>
                <button type="button" class="btn btn-outline btn-sm" id="add-custom-shop-type-btn" title="Add custom shop type">+</button>
              </div>
            </div>
            <div class="form-group">
              <label for="sale-cust-address">Complete Address <span class="required-star">*</span></label>
              <input id="sale-cust-address" type="text" class="form-control" placeholder="Shop name, street, village/city" required />
            </div>
          </div>
        </div>

        <!-- STEP 5: Payment, Notes & Summary -->
        <div class="step-card">
          <span class="step-badge">Step 5 &bull; Payment &amp; Sale Confirmation</span>
          <div class="form-grid">
            <div class="form-group">
              <label for="sale-payment-status">Payment Status</label>
              <select id="sale-payment-status" class="form-control">
                <option value="Paid">Paid</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Partial">Partial</option>
              </select>
            </div>
            <div class="form-group">
              <label for="sale-notes">Notes (optional)</label>
              <input id="sale-notes" type="text" class="form-control" placeholder="Warranty or delivery notes..." />
            </div>
          </div>

          <div id="sale-summary-box" class="sale-summary-box" style="margin-top:16px;"></div>

          <div style="margin-top:18px; display:flex; justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-lg full-width-mobile" id="save-sale-btn">
              <i data-lucide="check-circle-2"></i> Complete Sale &amp; Save
            </button>
          </div>
        </div>
      </form>

      <!-- Sales History Table -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title"><i data-lucide="receipt"></i> Sales History</h3>
        </div>
        <div class="table-toolbar">
          <div class="table-filters">
            <input type="search" id="sale-filter-search" class="form-control" placeholder="Search customer name or mobile..." value="${escapeHtml(filterSearch)}" />
            <input type="date" id="sale-filter-date" class="form-control" value="${escapeHtml(filterDate)}" />
            <select id="sale-filter-inst" class="form-control">
              <option value="">All Instruments</option>
              ${activeInstruments.map((i) => `<option value="${i.id}" ${filterInstrument === i.id ? "selected" : ""}>${escapeHtml(i.name)}</option>`).join("")}
            </select>
            <select id="sale-filter-shop" class="form-control">
              <option value="">All Shop Types</option>
              ${shopTypes.map((st) => `<option value="${escapeHtml(st.name)}" ${filterShopType === st.name ? "selected" : ""}>${escapeHtml(st.name)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div id="sales-history-table-wrap"></div>
      </div>
    `;

    renderSaleLines();
    updateSaleSummary();
    bindEvents();
    await loadSalesHistory();
    refreshIcons(container);
  }

  function getRequestedQtyForInstrument(instId, excludeIdx = -1) {
    return saleLines.reduce((sum, l, idx) => {
      if (idx !== excludeIdx && l.instrument_id === instId) {
        return sum + (Number(l.quantity) || 0);
      }
      return sum;
    }, 0);
  }

  function renderSaleLines() {
    const wrap = container.querySelector("#sale-lines-container");
    wrap.innerHTML = saleLines.map((line, idx) => {
      const info = line.instrument_id ? stockInfoMap.get(line.instrument_id) : null;
      const otherLinesQty = line.instrument_id ? getRequestedQtyForInstrument(line.instrument_id, idx) : 0;
      const availForLine = info ? Math.max(0, Number(info.closing_stock) - otherLinesQty) : null;
      const reqQty = Number(line.quantity || 0);
      const exceeds = info && reqQty > availForLine;

      return `
        <div class="line-item-card" data-sale-line="${idx}">
          <div class="line-item-header">
            <span class="line-item-title">Scale Item #${idx + 1}</span>
            ${saleLines.length > 1 ? `<button type="button" class="btn btn-outline btn-sm" data-remove-sale-line="${idx}">Remove</button>` : ""}
          </div>
          <div class="form-grid-3">
            <div class="form-group">
              <label>Instrument <span class="required-star">*</span></label>
              <select class="form-control sale-inst-select" data-idx="${idx}" required>
                <option value="">-- Select Instrument --</option>
                ${activeInstruments.map((i) => `<option value="${i.id}" ${line.instrument_id === i.id ? "selected" : ""}>${escapeHtml(i.name)}</option>`).join("")}
              </select>
            </div>
            <div class="form-group">
              <label>Sale Quantity <span class="required-star">*</span></label>
              <input
                type="number"
                min="1"
                step="1"
                ${availForLine !== null ? `max="${availForLine}"` : ""}
                class="form-control sale-qty-input"
                data-idx="${idx}"
                value="${escapeHtml(line.quantity)}"
                placeholder="Enter quantity"
                required
              />
            </div>
            <div class="form-group">
              <label>Selling Price / Unit (optional)</label>
              <input type="number" min="0" step="0.01" class="form-control sale-price-input" data-idx="${idx}" value="${escapeHtml(line.unit_price)}" placeholder="₹ per scale" />
            </div>
          </div>

          ${info ? `
            <div class="stock-info-banner ${availForLine <= 0 || exceeds ? "stock-empty" : "stock-ok"}">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <strong>Stock Availability: ${escapeHtml(info.instrument_name)}</strong>
                <span class="badge ${availForLine <= 0 ? "badge-danger" : "badge-success"}">Available to Sell: ${availForLine}</span>
              </div>
              <div class="stock-metrics-grid">
                <div class="stock-metric-pill"><span>Prev Month Closing</span><strong>${info.opening_stock}</strong></div>
                <div class="stock-metric-pill"><span>Purchased This Month</span><strong>+${info.purchased}</strong></div>
                <div class="stock-metric-pill"><span>Total Available</span><strong>${info.total_available}</strong></div>
                <div class="stock-metric-pill"><span>Sold This Month</span><strong>-${info.sold}</strong></div>
                <div class="stock-metric-pill"><span>Current Available</span><strong>${info.closing_stock}</strong></div>
              </div>
              ${exceeds ? `
                <div class="alert-box alert-danger" style="margin-top:10px; margin-bottom:0;">
                  <i data-lucide="alert-triangle"></i>
                  <span><strong>Not enough stock available!</strong> Only ${availForLine} unit(s) available, cannot sell ${reqQty}.</span>
                </div>
              ` : ""}
            </div>
          ` : ""}
        </div>
      `;
    }).join("");

    wrap.querySelectorAll(".sale-inst-select").forEach((sel) => {
      sel.addEventListener("change", (e) => {
        saleLines[Number(e.target.dataset.idx)].instrument_id = e.target.value;
        renderSaleLines();
        updateSaleSummary();
        refreshIcons(wrap);
      });
    });

    wrap.querySelectorAll(".sale-qty-input").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        saleLines[Number(e.target.dataset.idx)].quantity = e.target.value;
        updateSaleSummary();
        // Update live warning without losing input focus
        const idx = Number(e.target.dataset.idx);
        const card = wrap.querySelector(`[data-sale-line="${idx}"]`);
        const line = saleLines[idx];
        const info = line.instrument_id ? stockInfoMap.get(line.instrument_id) : null;
        if (info && card) {
          const otherQty = getRequestedQtyForInstrument(line.instrument_id, idx);
          const avail = Math.max(0, Number(info.closing_stock) - otherQty);
          const req = Number(line.quantity || 0);
          let warn = card.querySelector(".inline-stock-warn");
          if (req > avail) {
            if (!warn) {
              warn = document.createElement("div");
              warn.className = "alert-box alert-danger inline-stock-warn";
              warn.style.marginTop = "10px";
              warn.style.marginBottom = "0";
              card.querySelector(".stock-info-banner")?.appendChild(warn);
            }
            warn.innerHTML = `<span><strong>Not enough stock available!</strong> Only ${avail} unit(s) available, cannot sell ${req}.</span>`;
          } else if (warn) {
            warn.remove();
          }
        }
      });
    });

    wrap.querySelectorAll(".sale-price-input").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        saleLines[Number(e.target.dataset.idx)].unit_price = e.target.value;
        updateSaleSummary();
      });
    });

    wrap.querySelectorAll("[data-remove-sale-line]").forEach((btn) => {
      btn.addEventListener("click", () => {
        saleLines.splice(Number(btn.dataset.removeSaleLine), 1);
        renderSaleLines();
        updateSaleSummary();
      });
    });
  }

  function updateSaleSummary() {
    const box = container.querySelector("#sale-summary-box");
    const validLines = saleLines.filter((l) => l.instrument_id && Number(l.quantity) > 0);
    const totalQty = validLines.reduce((s, l) => s + Number(l.quantity), 0);
    const totalAmt = validLines.reduce((s, l) => s + (l.unit_price !== "" ? Number(l.quantity) * Number(l.unit_price) : 0), 0);
    const hasPrices = validLines.some((l) => l.unit_price !== "");

    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; align-items:center;">
        <div>
          <strong style="color:var(--maroon); font-size:1rem;">Sale Summary</strong>
          <div style="font-size:0.9rem; color:var(--body); margin-top:4px;">
            ${validLines.length === 0 ? "Select instruments and quantities above to preview summary." : validLines.map((l) => {
              const name = stockInfoMap.get(l.instrument_id)?.instrument_name || "Instrument";
              return `${escapeHtml(name)} &times; <strong>${Number(l.quantity)}</strong>`;
            }).join(" &nbsp;|&nbsp; ")}
          </div>
        </div>
        <div style="text-align:right;">
          <div>Total Quantity: <strong style="font-size:1.15rem; color:var(--maroon);">${totalQty}</strong></div>
          ${hasPrices ? `<div>Total Amount: <strong style="font-size:1.15rem; color:var(--emerald);">${escapeHtml(formatCurrency(totalAmt))}</strong></div>` : ""}
        </div>
      </div>
    `;
  }

  function bindEvents() {
    const dateInput = container.querySelector("#sale-date");
    const monthDisplay = container.querySelector("#sale-month-display");
    const custSelect = container.querySelector("#sale-customer-select");
    const mobileInput = container.querySelector("#sale-cust-mobile");
    const nameInput = container.querySelector("#sale-cust-name");
    const shopSelect = container.querySelector("#sale-shop-type");
    const addrInput = container.querySelector("#sale-cust-address");
    const matchHint = container.querySelector("#customer-match-hint");

    let selectedCustomerId = null;

    dateInput.addEventListener("change", async () => {
      const { year, month } = getYearMonthFromDate(dateInput.value);
      monthDisplay.value = formatMonthYear(year, month);
      await refreshStockInfo(dateInput.value);
      renderSaleLines();
    });

    function fillCustomer(c) {
      if (!c) {
        selectedCustomerId = null;
        matchHint.style.display = "none";
        return;
      }
      selectedCustomerId = c.id;
      mobileInput.value = c.mobile;
      nameInput.value = c.name;
      addrInput.value = c.address || "";
      if (Array.from(shopSelect.options).some((o) => o.value === c.shop_type)) {
        shopSelect.value = c.shop_type;
      }
      matchHint.textContent = `Existing customer matched: ${c.name}`;
      matchHint.style.display = "block";
    }

    custSelect.addEventListener("change", () => {
      const c = customers.find((x) => x.id === custSelect.value);
      fillCustomer(c || null);
    });

    mobileInput.addEventListener("input", () => {
      const normalized = normalizeMobile(mobileInput.value);
      const found = customers.find((c) => normalizeMobile(c.mobile) === normalized);
      if (found) {
        fillCustomer(found);
      } else {
        selectedCustomerId = null;
        matchHint.style.display = "none";
      }
    });

    container.querySelector("#add-sale-line-btn").addEventListener("click", () => {
      saleLines.push({ instrument_id: "", quantity: "", unit_price: "" });
      renderSaleLines();
      updateSaleSummary();
      refreshIcons(container);
    });

    container.querySelector("#add-custom-shop-type-btn").addEventListener("click", () => {
      openModal({
        title: "Add Custom Shop / Business Type",
        size: "sm",
        bodyHtml: `
          <form id="new-shop-type-form" class="form-stack">
            <div class="form-group">
              <label for="new-shop-type-name">Shop Type Name <span class="required-star">*</span></label>
              <input id="new-shop-type-name" type="text" class="form-control" placeholder="e.g., Dairy Farm, Hardware Store" required />
            </div>
            <button type="submit" class="btn btn-primary btn-block">Add Shop Type</button>
          </form>
        `,
        onMount(el, close) {
          el.querySelector("#new-shop-type-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const typeName = el.querySelector("#new-shop-type-name").value.trim();
            if (!typeName) return;
            try {
              const { error } = await ctx.sb.from("shop_types").insert({ name: typeName, is_default: false });
              if (error) throw error;
              shopTypes = await ctx.loadShopTypes();
              shopSelect.innerHTML = shopTypes.map((st) => `<option value="${escapeHtml(st.name)}">${escapeHtml(st.name)}</option>`).join("");
              shopSelect.value = typeName;
              showToast(`Shop type "${typeName}" added!`, "success");
              close();
            } catch (err) {
              showToast(friendlyErrorMessage(err, "Could not add shop type."), "error");
            }
          });
        },
      });
    });

    const form = container.querySelector("#sale-form");
    const saveBtn = container.querySelector("#save-sale-btn");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const saleDate = dateInput.value;
      const custMobile = normalizeMobile(mobileInput.value);
      const custName = nameInput.value.trim();
      const shopType = shopSelect.value;
      const custAddress = addrInput.value.trim();
      const paymentStatus = container.querySelector("#sale-payment-status").value;
      const notes = container.querySelector("#sale-notes").value.trim();

      if (!saleDate) {
        showToast("Please select a valid sale date.", "error");
        return;
      }
      if (!isValidMobile(custMobile)) {
        showToast("Please enter a valid 10-digit mobile number.", "error");
        return;
      }
      if (!custName || !custAddress) {
        showToast("Customer name and complete address are required.", "error");
        return;
      }

      // Validate stock totals per instrument across all lines
      const qtyByInst = new Map();
      const cleanedItems = [];
      for (const line of saleLines) {
        const qty = Number(line.quantity);
        if (!line.instrument_id) {
          showToast("Please select an instrument for every item.", "error");
          return;
        }
        if (!Number.isInteger(qty) || qty <= 0) {
          showToast("Please enter a valid quantity greater than zero.", "error");
          return;
        }
        if (line.unit_price !== "" && Number(line.unit_price) < 0) {
          showToast("Selling price cannot be negative.", "error");
          return;
        }
        qtyByInst.set(line.instrument_id, (qtyByInst.get(line.instrument_id) || 0) + qty);
        cleanedItems.push({
          instrument_id: line.instrument_id,
          quantity: qty,
          unit_price: line.unit_price === "" ? null : Number(line.unit_price),
        });
      }

      for (const [instId, totalRequested] of qtyByInst.entries()) {
        const info = stockInfoMap.get(instId);
        const avail = Number(info?.closing_stock ?? 0);
        if (totalRequested > avail) {
          showToast(`Not enough stock available for ${info?.instrument_name || "instrument"} (Available: ${avail}).`, "error");
          return;
        }
      }

      const restore = setButtonLoading(saveBtn, "Saving Sale...");
      try {
        const { data: res, error } = await ctx.sb.rpc("create_sale_tx", {
          p_sale_date: saleDate,
          p_customer_id: selectedCustomerId,
          p_customer_name: custName,
          p_customer_mobile: custMobile,
          p_shop_type: shopType,
          p_customer_address: custAddress,
          p_payment_status: paymentStatus,
          p_notes: notes,
          p_idempotency_key: idempotencyKey,
          p_items: cleanedItems,
        });
        if (error) throw error;

        showToast("Sale saved successfully!", "success");
        idempotencyKey = generateIdempotencyKey();

        // Fetch full saved sale for receipt
        const { data: savedSale } = await ctx.sb
          .from("sales")
          .select("*, sale_items(quantity, unit_price, is_active, instruments(name))")
          .eq("id", res.id)
          .single();

        saleLines = [{ instrument_id: "", quantity: "", unit_price: "" }];
        customers = await ctx.loadCustomers();
        await refreshStockInfo(saleDate);
        await renderShell();

        if (savedSale) {
          openReceiptModal(ctx.businessSettings, savedSale);
        }
      } catch (err) {
        showToast(friendlyErrorMessage(err, "Could not save sale. Please check stock and try again."), "error");
        restore();
      }
    });

    // History filter handlers
    container.querySelector("#sale-filter-search").addEventListener("input", (e) => {
      filterSearch = e.target.value;
      loadSalesHistory();
    });
    container.querySelector("#sale-filter-date").addEventListener("change", (e) => {
      filterDate = e.target.value;
      loadSalesHistory();
    });
    container.querySelector("#sale-filter-inst").addEventListener("change", (e) => {
      filterInstrument = e.target.value;
      loadSalesHistory();
    });
    container.querySelector("#sale-filter-shop").addEventListener("change", (e) => {
      filterShopType = e.target.value;
      loadSalesHistory();
    });
  }

  async function loadSalesHistory() {
    const wrap = container.querySelector("#sales-history-table-wrap");
    let query = ctx.sb
      .from("sales")
      .select("*, sale_items(id, instrument_id, quantity, unit_price, is_active, instruments(name))")
      .eq("is_archived", false)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100);

    if (filterDate) query = query.eq("sale_date", filterDate);
    if (filterShopType) query = query.eq("shop_type", filterShopType);

    const { data, error } = await query;
    if (error) {
      wrap.innerHTML = `<div class="alert-box alert-danger">Could not load sales history.</div>`;
      return;
    }

    const flatRows = [];
    (data || []).forEach((s) => {
      (s.sale_items || []).filter((it) => it.is_active !== false).forEach((it) => {
        if (filterInstrument && it.instrument_id !== filterInstrument) return;
        const hay = `${s.customer_name} ${s.customer_mobile} ${s.shop_type} ${s.receipt_no} ${it.instruments?.name || ""}`.toLowerCase();
        if (filterSearch && !hay.includes(filterSearch.toLowerCase())) return;
        flatRows.push({ sale: s, item: it });
      });
    });

    if (flatRows.length === 0) {
      wrap.innerHTML = `<div class="empty-state"><h4>No sales records found</h4><p>Complete a sale above or adjust your search filters.</p></div>`;
      return;
    }

    wrap.innerHTML = `
      <div class="table-responsive">
        <table class="data-table mobile-cards">
          <thead>
            <tr>
              <th>Sale Date</th>
              <th>Customer Name</th>
              <th>Mobile</th>
              <th>Shop Type</th>
              <th>Instrument</th>
              <th class="num">Sold Qty</th>
              <th class="num">Selling Price</th>
              <th>Address</th>
              <th>Payment</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${flatRows.map(({ sale: s, item: it }) => `
              <tr class="${s.status === "cancelled" ? "row-cancelled" : ""}">
                <td data-label="Sale Date">${escapeHtml(formatDate(s.sale_date))}<div class="mini-list-sub">${escapeHtml(s.receipt_no)}</div></td>
                <td data-label="Customer Name"><strong>${escapeHtml(s.customer_name)}</strong></td>
                <td data-label="Mobile">${escapeHtml(s.customer_mobile)}</td>
                <td data-label="Shop Type">${escapeHtml(s.shop_type)}</td>
                <td data-label="Instrument">${escapeHtml(it.instruments?.name || "Unknown")}</td>
                <td data-label="Sold Qty" class="num"><span class="badge badge-peach">${it.quantity}</span></td>
                <td data-label="Selling Price" class="num">${escapeHtml(formatCurrency(it.unit_price))}</td>
                <td data-label="Address">${escapeHtml(s.customer_address || "-")}</td>
                <td data-label="Payment" class="no-strike">
                  <span class="badge ${s.payment_status === "Paid" ? "badge-success" : s.payment_status === "Partial" ? "badge-warning" : "badge-danger"}">${escapeHtml(s.payment_status)}</span>
                </td>
                <td data-label="Actions" class="no-strike">
                  <div class="table-actions">
                    <button type="button" class="btn btn-cream btn-table" data-receipt-sale="${s.id}">Receipt</button>
                    ${s.status === "valid" ? `
                      <button type="button" class="btn btn-outline btn-table" data-edit-sale="${s.id}">Edit</button>
                      <button type="button" class="btn btn-danger btn-table" data-cancel-sale="${s.id}">Cancel</button>
                    ` : `<span class="badge badge-danger">Cancelled</span>`}
                  </div>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    wrap.querySelectorAll("[data-receipt-sale]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = data.find((x) => x.id === btn.dataset.receiptSale);
        if (s) openReceiptModal(ctx.businessSettings, s);
      });
    });

    wrap.querySelectorAll("[data-edit-sale]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = data.find((x) => x.id === btn.dataset.editSale);
        if (s) openEditSaleModal(ctx, s, activeInstruments, shopTypes, async () => {
          await refreshStockInfo(container.querySelector("#sale-date").value);
          renderSaleLines();
          await loadSalesHistory();
        });
      });
    });

    wrap.querySelectorAll("[data-cancel-sale]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const { confirmed, reason } = await showConfirm({
          title: "Cancel Sale?",
          message: "Cancelling this sale will return the sold units back to inventory and keep an audit record. Continue?",
          confirmText: "Yes, Cancel Sale",
          danger: true,
          requireReason: true,
          reasonLabel: "Cancellation Reason (optional)",
        });
        if (!confirmed) return;
        try {
          const { error } = await ctx.sb.rpc("cancel_sale_tx", {
            p_sale_id: btn.dataset.cancelSale,
            p_reason: reason,
          });
          if (error) throw error;
          showToast("Sale cancelled and stock restored.", "success");
          await refreshStockInfo(container.querySelector("#sale-date").value);
          renderSaleLines();
          await loadSalesHistory();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Could not cancel sale."), "error");
        }
      });
    });
  }

  await renderShell();
}

export function buildReceiptHtml(business, sale) {
  const items = (sale.sale_items || []).filter((it) => it.is_active !== false);
  const totalQty = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const totalAmt = items.reduce((sum, it) => sum + (it.unit_price != null ? Number(it.quantity) * Number(it.unit_price) : 0), 0);
  const logoSrc = business?.logo_url || "./assets/logo.png";

  return `
    <div class="receipt-sheet">
      <div class="receipt-header">
        <div class="receipt-brand">
          <img src="${escapeHtml(logoSrc)}" alt="Business Logo" onerror="this.src='./assets/logo.png'" />
          <div>
            <h2 style="color:var(--maroon); margin:0;">${escapeHtml(business?.business_name || "Weighing Scale Business")}</h2>
            ${business?.address ? `<div style="font-size:0.86rem; color:var(--body);">${escapeHtml(business.address)}</div>` : ""}
            ${business?.contact_number ? `<div style="font-size:0.86rem; color:var(--body);">Phone: ${escapeHtml(business.contact_number)}</div>` : ""}
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-weight:700; color:var(--maroon); font-size:1.1rem;">SALES RECEIPT</div>
          <div style="font-size:0.86rem;">Receipt: <strong>${escapeHtml(sale.receipt_no)}</strong></div>
          <div style="font-size:0.86rem;">Date: ${escapeHtml(formatDate(sale.sale_date))}</div>
        </div>
      </div>

      <div class="receipt-meta-grid">
        <div><strong>Customer Name:</strong> ${escapeHtml(sale.customer_name)}</div>
        <div><strong>Mobile Number:</strong> ${escapeHtml(sale.customer_mobile)}</div>
        <div><strong>Shop / Business Type:</strong> ${escapeHtml(sale.shop_type)}</div>
        <div><strong>Payment Status:</strong> ${escapeHtml(sale.payment_status)}</div>
        <div style="grid-column:1/-1;"><strong>Address:</strong> ${escapeHtml(sale.customer_address || "-")}</div>
      </div>

      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Instrument Name</th>
              <th class="num">Quantity</th>
              <th class="num">Unit Price</th>
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${items.map((it, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td>${escapeHtml(it.instruments?.name || "Instrument")}</td>
                <td class="num">${it.quantity}</td>
                <td class="num">${escapeHtml(formatCurrency(it.unit_price))}</td>
                <td class="num">${it.unit_price != null ? escapeHtml(formatCurrency(it.quantity * it.unit_price)) : "-"}</td>
              </tr>
            `).join("")}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="2">Total</td>
              <td class="num">${totalQty}</td>
              <td></td>
              <td class="num">${totalAmt > 0 ? escapeHtml(formatCurrency(totalAmt)) : "-"}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      ${sale.notes ? `<p style="margin-top:14px; font-size:0.88rem;"><strong>Notes:</strong> ${escapeHtml(sale.notes)}</p>` : ""}
      <p style="margin-top:18px; text-align:center; font-size:0.84rem; color:var(--muted);">Thank you for your business!</p>
    </div>
  `;
}

export function openReceiptModal(business, sale) {
  const html = buildReceiptHtml(business, sale);
  openModal({
    title: `Sales Receipt - ${sale.receipt_no}`,
    size: "md",
    bodyHtml: `
      ${html}
      <div class="modal-footer no-print" style="margin-top:16px; padding:12px 0 0; background:transparent;">
        <button type="button" class="btn btn-primary" id="print-receipt-btn">
          <i data-lucide="printer"></i> Print Receipt
        </button>
      </div>
    `,
    onMount(el) {
      el.querySelector("#print-receipt-btn").addEventListener("click", () => {
        const printRoot = document.getElementById("print-root");
        printRoot.innerHTML = html;
        document.body.classList.add("printing-custom");
        window.print();
        setTimeout(() => {
          document.body.classList.remove("printing-custom");
          printRoot.innerHTML = "";
        }, 500);
      });
    },
  });
}

export function openEditSaleModal(ctx, s, allInstruments, shopTypes, onUpdated) {
  const editItems = (s.sale_items || []).filter((it) => it.is_active !== false).map((it) => ({
    instrument_id: it.instrument_id,
    quantity: it.quantity,
    unit_price: it.unit_price ?? "",
  }));

  openModal({
    title: `Edit Sale (${s.receipt_no})`,
    size: "md",
    bodyHtml: `
      <form id="edit-sale-form" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label>Sale Date</label>
            <input type="date" id="es-date" class="form-control" value="${escapeHtml(s.sale_date)}" required />
          </div>
          <div class="form-group">
            <label>Payment Status</label>
            <select id="es-payment" class="form-control">
              <option value="Paid" ${s.payment_status === "Paid" ? "selected" : ""}>Paid</option>
              <option value="Unpaid" ${s.payment_status === "Unpaid" ? "selected" : ""}>Unpaid</option>
              <option value="Partial" ${s.payment_status === "Partial" ? "selected" : ""}>Partial</option>
            </select>
          </div>
          <div class="form-group">
            <label>Customer Name</label>
            <input type="text" id="es-name" class="form-control" value="${escapeHtml(s.customer_name)}" required />
          </div>
          <div class="form-group">
            <label>Mobile Number</label>
            <input type="tel" id="es-mobile" class="form-control" value="${escapeHtml(s.customer_mobile)}" required />
          </div>
          <div class="form-group">
            <label>Shop Type</label>
            <select id="es-shop" class="form-control">
              ${shopTypes.map((st) => `<option value="${escapeHtml(st.name)}" ${st.name === s.shop_type ? "selected" : ""}>${escapeHtml(st.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Address</label>
            <input type="text" id="es-addr" class="form-control" value="${escapeHtml(s.customer_address || "")}" />
          </div>
        </div>

        <div id="es-items-wrap" class="line-items-container"></div>

        <div class="form-grid">
          <div class="form-group">
            <label>Edit Reason (audit trail)</label>
            <input type="text" id="es-reason" class="form-control" placeholder="e.g., Corrected quantity" />
          </div>
          <div class="form-group">
            <label>Notes</label>
            <input type="text" id="es-notes" class="form-control" value="${escapeHtml(s.notes || "")}" />
          </div>
        </div>
        <button type="submit" id="es-save-btn" class="btn btn-primary btn-block">Save Sale Changes</button>
      </form>
    `,
    onMount(el, close) {
      const wrap = el.querySelector("#es-items-wrap");
      wrap.innerHTML = editItems.map((it, idx) => `
        <div class="line-item-card">
          <div class="form-grid-3">
            <div class="form-group">
              <label>Instrument</label>
              <select class="form-control es-inst" data-idx="${idx}">
                ${allInstruments.map((i) => `<option value="${i.id}" ${i.id === it.instrument_id ? "selected" : ""}>${escapeHtml(i.name)}</option>`).join("")}
              </select>
            </div>
            <div class="form-group">
              <label>Quantity</label>
              <input type="number" min="1" class="form-control es-qty" data-idx="${idx}" value="${it.quantity}" required />
            </div>
            <div class="form-group">
              <label>Selling Price</label>
              <input type="number" min="0" step="0.01" class="form-control es-price" data-idx="${idx}" value="${escapeHtml(it.unit_price)}" />
            </div>
          </div>
        </div>
      `).join("");

      wrap.querySelectorAll(".es-inst").forEach((x) => x.addEventListener("change", (e) => { editItems[Number(e.target.dataset.idx)].instrument_id = e.target.value; }));
      wrap.querySelectorAll(".es-qty").forEach((x) => x.addEventListener("input", (e) => { editItems[Number(e.target.dataset.idx)].quantity = Number(e.target.value); }));
      wrap.querySelectorAll(".es-price").forEach((x) => x.addEventListener("input", (e) => { editItems[Number(e.target.dataset.idx)].unit_price = e.target.value; }));

      el.querySelector("#edit-sale-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = el.querySelector("#es-save-btn");
        const restore = setButtonLoading(btn, "Saving...");
        try {
          const { error } = await ctx.sb.rpc("update_sale_tx", {
            p_sale_id: s.id,
            p_sale_date: el.querySelector("#es-date").value,
            p_customer_id: s.customer_id,
            p_customer_name: el.querySelector("#es-name").value.trim(),
            p_customer_mobile: el.querySelector("#es-mobile").value.trim(),
            p_shop_type: el.querySelector("#es-shop").value,
            p_customer_address: el.querySelector("#es-addr").value.trim(),
            p_payment_status: el.querySelector("#es-payment").value,
            p_notes: el.querySelector("#es-notes").value.trim(),
            p_items: editItems.map((x) => ({
              instrument_id: x.instrument_id,
              quantity: Number(x.quantity),
              unit_price: x.unit_price === "" ? null : Number(x.unit_price),
            })),
            p_reason: el.querySelector("#es-reason").value.trim(),
          });
          if (error) throw error;
          showToast("Sale updated and stock recalculated!", "success");
          close();
          if (onUpdated) onUpdated();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Could not update sale."), "error");
          restore();
        }
      });
    },
  });
}
