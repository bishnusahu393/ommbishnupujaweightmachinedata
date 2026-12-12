import { friendlyErrorMessage } from "./supabase.js";
import { openPurchaseDetailModal, openEditPurchaseModal } from "./purchases.js";
import { openReceiptModal, openEditSaleModal } from "./sales.js";
import {
  escapeHtml,
  formatDate,
  openModal,
  showToast,
  showConfirm,
  refreshIcons,
} from "./utilities.js";

export async function renderTransactions(container, ctx) {
  let typeFilter = "all"; // 'all' | 'sales' | 'purchases'
  let dateFilter = "";
  let monthFilter = "";
  let instFilter = "";
  let searchFilter = "";

  const [instruments, dealers, shopTypes] = await Promise.all([
    ctx.loadInstruments(),
    ctx.loadDealers(),
    ctx.loadShopTypes(),
  ]);

  async function renderView() {
    let purQuery = ctx.sb
      .from("purchases")
      .select("*, purchase_items(id, instrument_id, quantity, unit_price, is_active, instruments(name))")
      .eq("is_archived", false)
      .order("purchase_date", { ascending: false })
      .limit(150);

    let saleQuery = ctx.sb
      .from("sales")
      .select("*, sale_items(id, instrument_id, quantity, unit_price, is_active, instruments(name))")
      .eq("is_archived", false)
      .order("sale_date", { ascending: false })
      .limit(150);

    if (dateFilter) {
      purQuery = purQuery.eq("purchase_date", dateFilter);
      saleQuery = saleQuery.eq("sale_date", dateFilter);
    }
    if (monthFilter) {
      const [y, m] = monthFilter.split("-").map(Number);
      const last = new Date(y, m, 0).getDate();
      const s = `${monthFilter}-01`;
      const e = `${monthFilter}-${String(last).padStart(2, "0")}`;
      purQuery = purQuery.gte("purchase_date", s).lte("purchase_date", e);
      saleQuery = saleQuery.gte("sale_date", s).lte("sale_date", e);
    }

    const [{ data: purchases }, { data: sales }] = await Promise.all([purQuery, saleQuery]);

    const combined = [];
    if (typeFilter === "all" || typeFilter === "sales") {
      (sales || []).forEach((s) => {
        const items = (s.sale_items || []).filter((i) => i.is_active !== false);
        if (instFilter && !items.some((i) => i.instrument_id === instFilter)) return;
        const desc = items.map((i) => `${i.instruments?.name || "Scale"} x${i.quantity}`).join(", ");
        const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);
        const hay = `${s.customer_name} ${s.customer_mobile} ${s.receipt_no} ${desc}`.toLowerCase();
        if (searchFilter && !hay.includes(searchFilter.toLowerCase())) return;
        combined.push({
          kind: "sale",
          id: s.id,
          date: s.sale_date,
          ref: s.receipt_no,
          party: `${s.customer_name} (${s.customer_mobile})`,
          itemsDesc: desc,
          qty: totalQty,
          status: s.status,
          raw: s,
        });
      });
    }

    if (typeFilter === "all" || typeFilter === "purchases") {
      (purchases || []).forEach((p) => {
        const items = (p.purchase_items || []).filter((i) => i.is_active !== false);
        if (instFilter && !items.some((i) => i.instrument_id === instFilter)) return;
        const desc = items.map((i) => `${i.instruments?.name || "Scale"} x${i.quantity}`).join(", ");
        const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);
        const hay = `${p.dealer_name} ${p.invoice_number} ${p.reference_no} ${desc}`.toLowerCase();
        if (searchFilter && !hay.includes(searchFilter.toLowerCase())) return;
        combined.push({
          kind: "purchase",
          id: p.id,
          date: p.purchase_date,
          ref: p.reference_no,
          party: p.dealer_name,
          itemsDesc: desc,
          qty: totalQty,
          status: p.status,
          raw: p,
        });
      });
    }

    combined.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    container.innerHTML = `
      <div class="page-header-bar">
        <div>
          <h2>Transaction History &amp; Audit Trail</h2>
          <p class="page-subtitle">View, edit, or safely cancel purchase and sale transactions with full audit history</p>
        </div>
        <button type="button" class="btn btn-cream" id="btn-view-audit-logs">
          <i data-lucide="shield-check"></i> View Audit Trail
        </button>
      </div>

      <div class="card">
        <div class="table-toolbar">
          <div class="table-filters">
            <select id="tx-type" class="form-control">
              <option value="all" ${typeFilter === "all" ? "selected" : ""}>All Transactions</option>
              <option value="sales" ${typeFilter === "sales" ? "selected" : ""}>Sales Only</option>
              <option value="purchases" ${typeFilter === "purchases" ? "selected" : ""}>Purchases Only</option>
            </select>
            <input type="search" id="tx-search" class="form-control" value="${escapeHtml(searchFilter)}" placeholder="Search customer, dealer, ref..." />
            <input type="date" id="tx-date" class="form-control" value="${escapeHtml(dateFilter)}" />
            <input type="month" id="tx-month" class="form-control" value="${escapeHtml(monthFilter)}" />
            <select id="tx-inst" class="form-control">
              <option value="">All Instruments</option>
              ${instruments.map((i) => `<option value="${i.id}" ${instFilter === i.id ? "selected" : ""}>${escapeHtml(i.name)}</option>`).join("")}
            </select>
          </div>
          <span class="badge badge-violet">${combined.length} Records</span>
        </div>

        <div class="table-responsive">
          <table class="data-table mobile-cards">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Reference</th>
                <th>Customer / Dealer</th>
                <th>Instruments &amp; Qty</th>
                <th class="num">Total Qty</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${combined.length === 0 ? `
                <tr><td colspan="8"><div class="empty-state"><h4>No matching transactions</h4></div></td></tr>
              ` : combined.map((t) => `
                <tr class="${t.status === "cancelled" ? "row-cancelled" : ""}">
                  <td data-label="Date">${escapeHtml(formatDate(t.date))}</td>
                  <td data-label="Type" class="no-strike">
                    <span class="badge ${t.kind === "sale" ? "badge-peach" : "badge-info"}">${t.kind === "sale" ? "Sale" : "Purchase"}</span>
                  </td>
                  <td data-label="Reference">${escapeHtml(t.ref)}</td>
                  <td data-label="Party"><strong>${escapeHtml(t.party)}</strong></td>
                  <td data-label="Items">${escapeHtml(t.itemsDesc)}</td>
                  <td data-label="Total Qty" class="num">${t.qty}</td>
                  <td data-label="Status" class="no-strike">
                    <span class="badge ${t.status === "cancelled" ? "badge-danger" : "badge-success"}">${escapeHtml(t.status)}</span>
                  </td>
                  <td data-label="Actions" class="no-strike">
                    <div class="table-actions">
                      <button type="button" class="btn btn-cream btn-table" data-tx-view="${t.kind}:${t.id}">View</button>
                      ${t.status === "valid" ? `
                        <button type="button" class="btn btn-outline btn-table" data-tx-edit="${t.kind}:${t.id}">Edit</button>
                        <button type="button" class="btn btn-danger btn-table" data-tx-cancel="${t.kind}:${t.id}">Cancel</button>
                      ` : ""}
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector("#tx-type").addEventListener("change", (e) => { typeFilter = e.target.value; renderView(); });
    container.querySelector("#tx-search").addEventListener("input", (e) => { searchFilter = e.target.value; renderView(); });
    container.querySelector("#tx-date").addEventListener("change", (e) => { dateFilter = e.target.value; renderView(); });
    container.querySelector("#tx-month").addEventListener("change", (e) => { monthFilter = e.target.value; renderView(); });
    container.querySelector("#tx-inst").addEventListener("change", (e) => { instFilter = e.target.value; renderView(); });

    container.querySelector("#btn-view-audit-logs").addEventListener("click", () => openAuditLogModal(ctx));

    container.querySelectorAll("[data-tx-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [kind, id] = btn.dataset.txView.split(":");
        const entry = combined.find((x) => x.kind === kind && x.id === id);
        if (!entry) return;
        if (kind === "sale") openReceiptModal(ctx.businessSettings, entry.raw);
        else openPurchaseDetailModal(entry.raw);
      });
    });

    container.querySelectorAll("[data-tx-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [kind, id] = btn.dataset.txEdit.split(":");
        const entry = combined.find((x) => x.kind === kind && x.id === id);
        if (!entry) return;
        if (kind === "sale") openEditSaleModal(ctx, entry.raw, instruments, shopTypes, () => renderView());
        else openEditPurchaseModal(ctx, entry.raw, instruments, dealers, () => renderView());
      });
    });

    container.querySelectorAll("[data-tx-cancel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [kind, id] = btn.dataset.txCancel.split(":");
        const { confirmed, reason } = await showConfirm({
          title: `Cancel ${kind === "sale" ? "Sale" : "Purchase"}?`,
          message: "This will mark the transaction as Cancelled, reverse its stock impact, and keep a permanent audit trail.",
          confirmText: "Yes, Cancel Transaction",
          danger: true,
          requireReason: true,
        });
        if (!confirmed) return;
        try {
          const rpcName = kind === "sale" ? "cancel_sale_tx" : "cancel_purchase_tx";
          const arg = kind === "sale" ? { p_sale_id: id, p_reason: reason } : { p_purchase_id: id, p_reason: reason };
          const { error } = await ctx.sb.rpc(rpcName, arg);
          if (error) throw error;
          showToast("Transaction cancelled and stock recalculated.", "success");
          renderView();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Cannot cancel this transaction."), "error");
        }
      });
    });

    refreshIcons(container);
  }

  await renderView();
}

async function openAuditLogModal(ctx) {
  const { data: logs, error } = await ctx.sb
    .from("audit_logs")
    .select("*")
    .eq("is_archived", false)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    showToast("Could not load audit trail.", "error");
    return;
  }

  openModal({
    title: "Recent Audit Trail",
    size: "lg",
    bodyHtml: `
      ${(logs || []).length === 0 ? `<div class="empty-state"><p>No audit logs yet.</p></div>` : `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr><th>When</th><th>Entity</th><th>Action</th><th>Reason / Details</th></tr>
            </thead>
            <tbody>
              ${logs.map((l) => `
                <tr>
                  <td>${escapeHtml(formatDate(l.created_at))}</td>
                  <td><span class="badge badge-info">${escapeHtml(l.entity_type)}</span></td>
                  <td><span class="badge ${l.action === "CANCEL" ? "badge-danger" : l.action === "UPDATE" ? "badge-warning" : "badge-success"}">${escapeHtml(l.action)}</span></td>
                  <td>${escapeHtml(l.reason || JSON.stringify(l.new_data || {}))}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    `,
  });
}
