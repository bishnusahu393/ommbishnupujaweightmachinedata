import { friendlyErrorMessage } from "./supabase.js";
import {
  escapeHtml,
  todayISO,
  formatMonthYear,
  buildMonthYearOptions,
  exportToExcel,
  exportToPDF,
  openModal,
  showToast,
  setButtonLoading,
  refreshIcons,
} from "./utilities.js";

export async function renderInventory(container, ctx) {
  const now = new Date();
  let selectedYear = now.getFullYear();
  let selectedMonth = now.getMonth() + 1;
  let searchText = "";

  async function renderView() {
    const { monthOpts, yearOpts } = buildMonthYearOptions(selectedYear, selectedMonth);
    const periodLabel = formatMonthYear(selectedYear, selectedMonth);
    const threshold = Number(ctx.businessSettings?.low_stock_threshold ?? 5);

    const [rows, openingRows, allInstruments] = await Promise.all([
      ctx.loadMonthlyInventory(selectedYear, selectedMonth),
      ctx.sb.from("opening_stock").select("*"),
      ctx.loadInstruments(),
    ]);

    const openingMap = new Map((openingRows.data || []).map((o) => [o.instrument_id, o]));

    const filtered = rows.filter((r) =>
      !searchText || r.instrument_name.toLowerCase().includes(searchText.toLowerCase())
    );

    const totals = filtered.reduce(
      (acc, r) => {
        acc.opening += Number(r.opening_stock || 0);
        acc.purchased += Number(r.purchased || 0);
        acc.available += Number(r.total_available || 0);
        acc.sold += Number(r.sold || 0);
        acc.closing += Number(r.closing_stock || 0);
        return acc;
      },
      { opening: 0, purchased: 0, available: 0, sold: 0, closing: 0 }
    );

    const lowStockItems = rows.filter((r) => r.is_active && Number(r.closing_stock) <= threshold);

    container.innerHTML = `
      <div class="page-header-bar no-print">
        <div>
          <h2>Inventory Management</h2>
          <p class="page-subtitle">Monthly opening stock, purchases, sales, and automatic closing stock carry-forward</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="btn btn-cream" id="btn-opening-stock-setup">
            <i data-lucide="database"></i> Opening Stock Setup
          </button>
          <button type="button" class="btn btn-emerald" id="btn-inv-excel">
            <i data-lucide="file-spreadsheet"></i> Export Excel
          </button>
          <button type="button" class="btn btn-violet" id="btn-inv-pdf">
            <i data-lucide="file-text"></i> Download PDF
          </button>
          <button type="button" class="btn btn-outline" id="btn-inv-print">
            <i data-lucide="printer"></i> Print
          </button>
        </div>
      </div>

      ${lowStockItems.length > 0 ? `
        <div class="alert-box alert-warning no-print">
          <i data-lucide="alert-triangle"></i>
          <div>
            <strong>Low Stock Alert (${lowStockItems.length} instrument${lowStockItems.length > 1 ? "s" : ""} &le; ${threshold} units):</strong>
            <span>${lowStockItems.map((i) => `${escapeHtml(i.instrument_name)} (${i.closing_stock})`).join(", ")}</span>
          </div>
        </div>
      ` : ""}

      <div class="card">
        <div class="table-toolbar no-print">
          <div class="table-filters">
            <select id="inv-month" class="form-control">${monthOpts}</select>
            <select id="inv-year" class="form-control">${yearOpts}</select>
            <input type="search" id="inv-search" class="form-control" value="${escapeHtml(searchText)}" placeholder="Search instrument..." />
          </div>
          <span class="badge badge-violet">${escapeHtml(periodLabel)}</span>
        </div>

        <div class="totals-strip">
          <div class="total-chip">Opening: <strong>${totals.opening}</strong></div>
          <div class="total-chip">Purchased: <strong style="color:var(--maroon);">+${totals.purchased}</strong></div>
          <div class="total-chip">Total Available: <strong>${totals.available}</strong></div>
          <div class="total-chip">Sold: <strong style="color:var(--orange-dark);">-${totals.sold}</strong></div>
          <div class="total-chip">Closing Stock: <strong style="color:var(--emerald);">${totals.closing}</strong></div>
        </div>

        <div class="table-responsive">
          <table class="data-table mobile-cards">
            <thead>
              <tr>
                <th>Instrument</th>
                <th class="num">Previous Stock</th>
                <th class="num">Purchased</th>
                <th class="num">Total Available</th>
                <th class="num">Sold</th>
                <th class="num">Closing Stock</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr><td colspan="6"><div class="empty-state"><h4>No instruments match your search</h4></div></td></tr>
              ` : filtered.map((r) => {
                const isLow = r.is_active && r.closing_stock <= threshold;
                return `
                  <tr>
                    <td data-label="Instrument">
                      <strong>${escapeHtml(r.instrument_name)}</strong>
                      ${!r.is_active ? ` <span class="badge badge-neutral">Inactive</span>` : ""}
                      ${isLow ? ` <span class="badge ${r.closing_stock === 0 ? "badge-danger" : "badge-warning"}">Low</span>` : ""}
                    </td>
                    <td data-label="Previous Stock" class="num">${r.opening_stock}</td>
                    <td data-label="Purchased" class="num">${r.purchased}</td>
                    <td data-label="Total Available" class="num"><strong>${r.total_available}</strong></td>
                    <td data-label="Sold" class="num">${r.sold}</td>
                    <td data-label="Closing Stock" class="num">
                      <span class="badge ${r.closing_stock <= 0 ? "badge-danger" : isLow ? "badge-warning" : "badge-success"}">${r.closing_stock}</span>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
            <tfoot>
              <tr>
                <td>Total (${filtered.length} instruments)</td>
                <td class="num">${totals.opening}</td>
                <td class="num">${totals.purchased}</td>
                <td class="num">${totals.available}</td>
                <td class="num">${totals.sold}</td>
                <td class="num">${totals.closing}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;

    container.querySelector("#inv-month").addEventListener("change", (e) => {
      selectedMonth = Number(e.target.value);
      renderView();
    });
    container.querySelector("#inv-year").addEventListener("change", (e) => {
      selectedYear = Number(e.target.value);
      renderView();
    });
    container.querySelector("#inv-search").addEventListener("input", (e) => {
      searchText = e.target.value;
      renderView();
    });

    container.querySelector("#btn-opening-stock-setup").addEventListener("click", () => {
      openOpeningStockModal(ctx, allInstruments, openingMap, () => renderView());
    });

    container.querySelector("#btn-inv-excel").addEventListener("click", () => {
      const sheetRows = filtered.map((r) => ({
        Instrument: r.instrument_name,
        "Previous Stock": r.opening_stock,
        Purchased: r.purchased,
        "Total Available": r.total_available,
        Sold: r.sold,
        "Closing Stock": r.closing_stock,
      }));
      sheetRows.push({
        Instrument: "TOTAL",
        "Previous Stock": totals.opening,
        Purchased: totals.purchased,
        "Total Available": totals.available,
        Sold: totals.sold,
        "Closing Stock": totals.closing,
      });
      exportToExcel(
        [{ sheetName: "Inventory", rows: sheetRows }],
        `Inventory_${periodLabel.replace(/\s+/g, "_")}.xlsx`
      );
    });

    container.querySelector("#btn-inv-pdf").addEventListener("click", () => {
      exportToPDF({
        business: ctx.businessSettings,
        title: "Instrument-Wise Stock Report",
        periodLabel,
        summaryText: `Total Available: ${totals.available}  |  Total Sold: ${totals.sold}  |  Total Closing Stock: ${totals.closing}`,
        columns: ["Instrument", "Previous Stock", "Purchased", "Total Available", "Sold", "Closing Stock"],
        rows: [
          ...filtered.map((r) => [
            r.instrument_name,
            r.opening_stock,
            r.purchased,
            r.total_available,
            r.sold,
            r.closing_stock,
          ]),
          ["TOTAL", totals.opening, totals.purchased, totals.available, totals.sold, totals.closing],
        ],
        filename: `Inventory_Report_${periodLabel.replace(/\s+/g, "_")}.pdf`,
      });
    });

    container.querySelector("#btn-inv-print").addEventListener("click", () => window.print());
    refreshIcons(container);
  }

  await renderView();
}

function openOpeningStockModal(ctx, instruments, openingMap, onSaved) {
  openModal({
    title: "One-Time Opening Stock Setup",
    size: "md",
    bodyHtml: `
      <div class="alert-box alert-info">
        <i data-lucide="info"></i>
        <span>Enter existing stock quantities that were already in your shop before starting this software. Instruments with no entry start at 0.</span>
      </div>
      <form id="opening-stock-form" class="form-stack">
        <div class="form-group">
          <label for="os-instrument">Instrument Name <span class="required-star">*</span></label>
          <select id="os-instrument" class="form-control" required>
            <option value="">-- Select Instrument --</option>
            ${instruments.map((i) => {
              const existing = openingMap.get(i.id);
              return `<option value="${i.id}">${escapeHtml(i.name)}${existing ? ` (Current opening: ${existing.quantity})` : ""}</option>`;
            }).join("")}
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="os-qty">Opening Quantity <span class="required-star">*</span></label>
            <input id="os-qty" type="number" min="0" step="1" class="form-control" value="0" required />
          </div>
          <div class="form-group">
            <label for="os-date">Effective Date <span class="required-star">*</span></label>
            <input id="os-date" type="date" class="form-control" value="${todayISO()}" required />
          </div>
        </div>
        <div class="form-group">
          <label for="os-notes">Notes (optional)</label>
          <input id="os-notes" type="text" class="form-control" placeholder="e.g., Initial physical stock count" />
        </div>
        <button type="submit" id="os-save-btn" class="btn btn-primary btn-block">Save Opening Stock</button>
      </form>
    `,
    onMount(el, close) {
      const instSelect = el.querySelector("#os-instrument");
      const qtyInput = el.querySelector("#os-qty");
      const dateInput = el.querySelector("#os-date");
      const notesInput = el.querySelector("#os-notes");

      instSelect.addEventListener("change", () => {
        const existing = openingMap.get(instSelect.value);
        if (existing) {
          qtyInput.value = existing.quantity;
          dateInput.value = existing.effective_date;
          notesInput.value = existing.notes || "";
        } else {
          qtyInput.value = 0;
          dateInput.value = todayISO();
          notesInput.value = "";
        }
      });

      el.querySelector("#opening-stock-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const instId = instSelect.value;
        const qty = Number(qtyInput.value);
        if (!instId) {
          showToast("Please select an instrument.", "error");
          return;
        }
        if (!Number.isInteger(qty) || qty < 0) {
          showToast("Opening quantity cannot be negative.", "error");
          return;
        }
        const btn = el.querySelector("#os-save-btn");
        const restore = setButtonLoading(btn, "Saving...");
        try {
          const { error } = await ctx.sb.rpc("upsert_opening_stock_tx", {
            p_instrument_id: instId,
            p_quantity: qty,
            p_effective_date: dateInput.value,
            p_notes: notesInput.value.trim(),
          });
          if (error) throw error;
          showToast("Opening stock saved successfully!", "success");
          close();
          if (onSaved) onSaved();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Could not save opening stock."), "error");
          restore();
        }
      });
    },
  });
}
