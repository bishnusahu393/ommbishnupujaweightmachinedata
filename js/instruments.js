import { friendlyErrorMessage } from "./supabase.js";
import {
  escapeHtml,
  formatDate,
  openModal,
  showToast,
  setButtonLoading,
  refreshIcons,
} from "./utilities.js";

/**
 * Reusable Add New Instrument modal (also used inside Purchase Stock).
 */
export function openAddInstrumentModal(ctx, onCreated) {
  openModal({
    title: "Add New Weighing Scale Instrument",
    size: "sm",
    bodyHtml: `
      <form id="add-instrument-form" class="form-stack">
        <div class="form-group">
          <label for="new-inst-name">Instrument Name <span class="required-star">*</span></label>
          <input id="new-inst-name" type="text" class="form-control" placeholder="e.g., SANSUIANS 60 kg" required />
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="new-inst-brand">Brand Name (optional)</label>
            <input id="new-inst-brand" type="text" class="form-control" placeholder="e.g., SANSUIANS" />
          </div>
          <div class="form-group">
            <label for="new-inst-capacity">Capacity (optional)</label>
            <input id="new-inst-capacity" type="text" class="form-control" placeholder="e.g., 60 kg" />
          </div>
        </div>
        <div class="form-group">
          <label for="new-inst-notes">Notes (optional)</label>
          <textarea id="new-inst-notes" class="form-control" placeholder="Any notes about this scale..."></textarea>
        </div>
        <div class="modal-footer" style="padding:12px 0 0; background:transparent;">
          <button type="submit" class="btn btn-primary btn-block" id="save-new-inst-btn">
            <i data-lucide="plus-circle"></i> Save Instrument
          </button>
        </div>
      </form>
    `,
    onMount(el, close) {
      const form = el.querySelector("#add-instrument-form");
      const btn = el.querySelector("#save-new-inst-btn");
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = el.querySelector("#new-inst-name").value.trim();
        const brand = el.querySelector("#new-inst-brand").value.trim();
        const capacity = el.querySelector("#new-inst-capacity").value.trim();
        const notes = el.querySelector("#new-inst-notes").value.trim();

        if (!name) {
          showToast("Instrument name is required.", "error");
          return;
        }
        const restore = setButtonLoading(btn, "Saving...");
        try {
          const { data, error } = await ctx.sb
            .from("instruments")
            .insert({ name, brand, capacity, notes, is_active: true })
            .select()
            .single();
          if (error) throw error;
          showToast(`Instrument "${data.name}" added successfully!`, "success");
          close();
          if (typeof onCreated === "function") onCreated(data);
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Could not add instrument."), "error");
          restore();
        }
      });
    },
  });
}

export async function renderInstruments(container, ctx, params = {}) {
  let searchText = params.search || "";
  let statusFilter = "all";

  async function renderView() {
    const now = new Date();
    const [inventory, instruments] = await Promise.all([
      ctx.loadMonthlyInventory(now.getFullYear(), now.getMonth() + 1),
      ctx.loadInstruments(),
    ]);
    const stockMap = new Map(inventory.map((r) => [r.instrument_id, r]));
    const threshold = Number(ctx.businessSettings?.low_stock_threshold ?? 5);

    const filtered = instruments.filter((inst) => {
      const matchesSearch =
        !searchText ||
        inst.name.toLowerCase().includes(searchText.toLowerCase()) ||
        (inst.brand || "").toLowerCase().includes(searchText.toLowerCase()) ||
        (inst.capacity || "").toLowerCase().includes(searchText.toLowerCase());
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && inst.is_active) ||
        (statusFilter === "inactive" && !inst.is_active);
      return matchesSearch && matchesStatus;
    });

    container.innerHTML = `
      <div class="page-header-bar">
        <div>
          <h2>Instrument Management</h2>
          <p class="page-subtitle">Manage weighing scale models, active status, and live available stock</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-instrument">
          <i data-lucide="plus-circle"></i> Add New Instrument
        </button>
      </div>

      <div class="card">
        <div class="table-toolbar">
          <div class="table-filters">
            <input type="search" id="inst-search" class="form-control" value="${escapeHtml(searchText)}" placeholder="Search instrument, brand, capacity..." />
            <select id="inst-status-filter" class="form-control">
              <option value="all" ${statusFilter === "all" ? "selected" : ""}>All Status</option>
              <option value="active" ${statusFilter === "active" ? "selected" : ""}>Active Only</option>
              <option value="inactive" ${statusFilter === "inactive" ? "selected" : ""}>Inactive Only</option>
            </select>
          </div>
          <span class="badge badge-violet">${filtered.length} Instruments</span>
        </div>

        <div class="table-responsive">
          <table class="data-table mobile-cards">
            <thead>
              <tr>
                <th>#</th>
                <th>Instrument Name</th>
                <th>Brand</th>
                <th>Capacity</th>
                <th class="num">Available Stock</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr><td colspan="7"><div class="empty-state"><h4>No instruments found</h4><p>Try clearing your search or add a new instrument.</p></div></td></tr>
              ` : filtered.map((inst, idx) => {
                const stock = stockMap.get(inst.id)?.closing_stock ?? 0;
                const stockBadge = stock <= 0 ? "badge-danger" : stock <= threshold ? "badge-warning" : "badge-success";
                return `
                  <tr>
                    <td data-label="#">${idx + 1}</td>
                    <td data-label="Instrument Name"><strong>${escapeHtml(inst.name)}</strong>${inst.notes ? `<div class="mini-list-sub">${escapeHtml(inst.notes)}</div>` : ""}</td>
                    <td data-label="Brand">${escapeHtml(inst.brand || "-")}</td>
                    <td data-label="Capacity">${escapeHtml(inst.capacity || "-")}</td>
                    <td data-label="Available Stock" class="num"><span class="badge ${stockBadge}">${stock}</span></td>
                    <td data-label="Status">
                      <span class="badge ${inst.is_active ? "badge-success" : "badge-neutral"}">
                        ${inst.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td data-label="Actions">
                      <div class="table-actions">
                        <button type="button" class="btn btn-outline btn-table" data-edit-inst="${inst.id}">Edit</button>
                        <button type="button" class="btn btn-cream btn-table" data-hist-inst="${inst.id}">History</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector("#btn-add-instrument").addEventListener("click", () => {
      openAddInstrumentModal(ctx, () => renderView());
    });

    container.querySelector("#inst-search").addEventListener("input", (e) => {
      searchText = e.target.value;
      renderView();
    });

    container.querySelector("#inst-status-filter").addEventListener("change", (e) => {
      statusFilter = e.target.value;
      renderView();
    });

    container.querySelectorAll("[data-edit-inst]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const inst = instruments.find((i) => i.id === btn.dataset.editInst);
        if (inst) openEditInstrumentModal(ctx, inst, () => renderView());
      });
    });

    container.querySelectorAll("[data-hist-inst]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const inst = instruments.find((i) => i.id === btn.dataset.histInst);
        if (inst) openInstrumentHistoryModal(ctx, inst);
      });
    });

    refreshIcons(container);
  }

  await renderView();
}

function openEditInstrumentModal(ctx, inst, onSaved) {
  openModal({
    title: `Edit Instrument: ${inst.name}`,
    size: "sm",
    bodyHtml: `
      <form id="edit-inst-form" class="form-stack">
        <div class="form-group">
          <label for="edit-inst-name">Instrument Name <span class="required-star">*</span></label>
          <input id="edit-inst-name" type="text" class="form-control" value="${escapeHtml(inst.name)}" required />
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="edit-inst-brand">Brand Name</label>
            <input id="edit-inst-brand" type="text" class="form-control" value="${escapeHtml(inst.brand || "")}" />
          </div>
          <div class="form-group">
            <label for="edit-inst-capacity">Capacity</label>
            <input id="edit-inst-capacity" type="text" class="form-control" value="${escapeHtml(inst.capacity || "")}" />
          </div>
        </div>
        <div class="form-group">
          <label for="edit-inst-status">Status</label>
          <select id="edit-inst-status" class="form-control">
            <option value="true" ${inst.is_active ? "selected" : ""}>Active (Available for sales &amp; purchases)</option>
            <option value="false" ${!inst.is_active ? "selected" : ""}>Inactive (Hidden from new transactions, kept in reports)</option>
          </select>
        </div>
        <div class="form-group">
          <label for="edit-inst-notes">Notes</label>
          <textarea id="edit-inst-notes" class="form-control">${escapeHtml(inst.notes || "")}</textarea>
        </div>
        <button type="submit" id="save-edit-inst-btn" class="btn btn-primary btn-block">Update Instrument</button>
      </form>
    `,
    onMount(el, close) {
      const form = el.querySelector("#edit-inst-form");
      const btn = el.querySelector("#save-edit-inst-btn");
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = el.querySelector("#edit-inst-name").value.trim();
        if (!name) {
          showToast("Instrument name is required.", "error");
          return;
        }
        const restore = setButtonLoading(btn, "Updating...");
        try {
          const { error } = await ctx.sb
            .from("instruments")
            .update({
              name,
              brand: el.querySelector("#edit-inst-brand").value.trim(),
              capacity: el.querySelector("#edit-inst-capacity").value.trim(),
              is_active: el.querySelector("#edit-inst-status").value === "true",
              notes: el.querySelector("#edit-inst-notes").value.trim(),
            })
            .eq("id", inst.id);
          if (error) throw error;
          showToast("Instrument updated successfully.", "success");
          close();
          if (onSaved) onSaved();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Could not update instrument."), "error");
          restore();
        }
      });
    },
  });
}

async function openInstrumentHistoryModal(ctx, inst) {
  const [{ data: purItems }, { data: saleItems }, { data: openRow }] = await Promise.all([
    ctx.sb
      .from("purchase_items")
      .select("quantity, unit_price, is_active, purchases(reference_no, purchase_date, dealer_name, status, is_archived)")
      .eq("instrument_id", inst.id)
      .eq("is_active", true),
    ctx.sb
      .from("sale_items")
      .select("quantity, unit_price, is_active, sales(receipt_no, sale_date, customer_name, status, is_archived)")
      .eq("instrument_id", inst.id)
      .eq("is_active", true),
    ctx.sb
      .from("opening_stock")
      .select("*")
      .eq("instrument_id", inst.id)
      .maybeSingle(),
  ]);

  const rows = [];
  if (openRow && openRow.quantity > 0) {
    rows.push({
      date: openRow.effective_date,
      type: "Opening Stock",
      party: "Initial Balance",
      qty: `+${openRow.quantity}`,
      status: "valid",
    });
  }
  (purItems || []).forEach((p) => {
    if (!p.purchases || p.purchases.is_archived) return;
    rows.push({
      date: p.purchases.purchase_date,
      type: "Purchase",
      party: `${p.purchases.dealer_name} (${p.purchases.reference_no})`,
      qty: `+${p.quantity}`,
      status: p.purchases.status,
    });
  });
  (saleItems || []).forEach((s) => {
    if (!s.sales || s.sales.is_archived) return;
    rows.push({
      date: s.sales.sale_date,
      type: "Sale",
      party: `${s.sales.customer_name} (${s.sales.receipt_no})`,
      qty: `-${s.quantity}`,
      status: s.sales.status,
    });
  });

  rows.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  openModal({
    title: `Transaction History: ${inst.name}`,
    size: "md",
    bodyHtml: `
      ${rows.length === 0 ? `<div class="empty-state"><h4>No transaction history yet</h4><p>Purchases and sales for this instrument will appear here.</p></div>` : `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Party / Ref</th>
                <th class="num">Qty</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => `
                <tr class="${r.status === "cancelled" ? "row-cancelled" : ""}">
                  <td>${escapeHtml(formatDate(r.date))}</td>
                  <td><span class="badge ${r.type === "Purchase" ? "badge-info" : r.type === "Sale" ? "badge-peach" : "badge-violet"}">${escapeHtml(r.type)}</span></td>
                  <td>${escapeHtml(r.party)}</td>
                  <td class="num"><strong>${escapeHtml(r.qty)}</strong></td>
                  <td class="no-strike"><span class="badge ${r.status === "cancelled" ? "badge-danger" : "badge-success"}">${escapeHtml(r.status)}</span></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    `,
  });
}
