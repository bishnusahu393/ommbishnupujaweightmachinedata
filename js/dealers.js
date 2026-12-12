import { friendlyErrorMessage } from "./supabase.js";
import {
  escapeHtml,
  formatDate,
  formatCurrency,
  exportToExcel,
  openModal,
  showToast,
  setButtonLoading,
  refreshIcons,
} from "./utilities.js";

export async function renderDealers(container, ctx, params = {}) {
  let searchText = "";

  async function renderView() {
    const [{ data: dealers }, { data: purchases }] = await Promise.all([
      ctx.sb.from("dealers").select("*").order("name", { ascending: true }),
      ctx.sb
        .from("purchases")
        .select("id, dealer_id, dealer_name, purchase_date, reference_no, invoice_number, status, purchase_items(quantity, unit_price, is_active, instruments(name))")
        .eq("status", "valid")
        .order("purchase_date", { ascending: false }),
    ]);

    const statsByDealer = new Map();
    (purchases || []).forEach((p) => {
      const key = p.dealer_id || p.dealer_name;
      if (!statsByDealer.has(key)) {
        statsByDealer.set(key, { purchasesList: [], totalQty: 0 });
      }
      const st = statsByDealer.get(key);
      st.purchasesList.push(p);
      (p.purchase_items || []).filter((it) => it.is_active !== false).forEach((it) => {
        st.totalQty += Number(it.quantity || 0);
      });
    });

    const filtered = (dealers || []).filter((d) => {
      if (!searchText) return true;
      return `${d.name} ${d.business_name} ${d.mobile} ${d.address}`.toLowerCase().includes(searchText.toLowerCase());
    });

    container.innerHTML = `
      <div class="page-header-bar">
        <div>
          <h2>Dealer Management</h2>
          <p class="page-subtitle">Manage suppliers, view purchase history, and track stock bought from each dealer</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="btn btn-emerald" id="btn-export-dealers">
            <i data-lucide="file-spreadsheet"></i> Export Dealers
          </button>
          <button type="button" class="btn btn-primary" id="btn-add-dealer">
            <i data-lucide="plus-circle"></i> Add Dealer
          </button>
        </div>
      </div>

      <div class="card">
        <div class="table-toolbar">
          <div class="table-filters">
            <input type="search" id="dealer-search" class="form-control" value="${escapeHtml(searchText)}" placeholder="Search dealer name, business, mobile..." />
          </div>
          <span class="badge badge-violet">${filtered.length} Dealers</span>
        </div>

        <div class="table-responsive">
          <table class="data-table mobile-cards">
            <thead>
              <tr>
                <th>Dealer Name</th>
                <th>Business Name</th>
                <th>Mobile</th>
                <th>Address</th>
                <th class="num">Total Units Purchased</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr><td colspan="6"><div class="empty-state"><h4>No dealers found</h4><p>Add a dealer to get started.</p></div></td></tr>
              ` : filtered.map((d) => {
                const st = statsByDealer.get(d.id) || statsByDealer.get(d.name);
                return `
                  <tr>
                    <td data-label="Dealer Name"><strong>${escapeHtml(d.name)}</strong></td>
                    <td data-label="Business Name">${escapeHtml(d.business_name || "-")}</td>
                    <td data-label="Mobile">${escapeHtml(d.mobile || "-")}</td>
                    <td data-label="Address">${escapeHtml(d.address || "-")}</td>
                    <td data-label="Total Units" class="num"><span class="badge badge-info">${st ? st.totalQty : 0}</span></td>
                    <td data-label="Actions">
                      <div class="table-actions">
                        <button type="button" class="btn btn-cream btn-table" data-view-dealer="${d.id}">History</button>
                        <button type="button" class="btn btn-outline btn-table" data-edit-dealer="${d.id}">Edit</button>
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

    container.querySelector("#dealer-search").addEventListener("input", (e) => {
      searchText = e.target.value;
      renderView();
    });

    container.querySelector("#btn-add-dealer").addEventListener("click", () => {
      openDealerFormModal(ctx, null, () => renderView());
    });

    container.querySelector("#btn-export-dealers").addEventListener("click", () => {
      exportToExcel(
        [{
          sheetName: "Dealers",
          rows: filtered.map((d) => {
            const st = statsByDealer.get(d.id) || statsByDealer.get(d.name);
            return {
              "Dealer Name": d.name,
              "Business Name": d.business_name || "",
              "Mobile Number": d.mobile || "",
              Address: d.address || "",
              "Total Quantity Purchased": st ? st.totalQty : 0,
              Notes: d.notes || "",
            };
          }),
        }],
        "Dealers_List.xlsx"
      );
    });

    container.querySelectorAll("[data-view-dealer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dealer = (dealers || []).find((x) => x.id === btn.dataset.viewDealer);
        if (dealer) openDealerHistoryModal(dealer, statsByDealer.get(dealer.id) || statsByDealer.get(dealer.name));
      });
    });

    container.querySelectorAll("[data-edit-dealer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dealer = (dealers || []).find((x) => x.id === btn.dataset.editDealer);
        if (dealer) openDealerFormModal(ctx, dealer, () => renderView());
      });
    });

    if (params.dealerId) {
      const target = (dealers || []).find((x) => x.id === params.dealerId);
      params.dealerId = null;
      if (target) openDealerHistoryModal(target, statsByDealer.get(target.id) || statsByDealer.get(target.name));
    }

    refreshIcons(container);
  }

  await renderView();
}

function openDealerFormModal(ctx, dealer, onSaved) {
  const isEdit = Boolean(dealer);
  openModal({
    title: isEdit ? `Edit Dealer: ${dealer.name}` : "Add New Dealer",
    size: "sm",
    bodyHtml: `
      <form id="dealer-form" class="form-stack">
        <div class="form-group">
          <label>Dealer Name <span class="required-star">*</span></label>
          <input id="df-name" type="text" class="form-control" value="${escapeHtml(dealer?.name || "")}" required />
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Business Name</label>
            <input id="df-biz" type="text" class="form-control" value="${escapeHtml(dealer?.business_name || "")}" />
          </div>
          <div class="form-group">
            <label>Mobile Number</label>
            <input id="df-mobile" type="tel" class="form-control" value="${escapeHtml(dealer?.mobile || "")}" />
          </div>
        </div>
        <div class="form-group">
          <label>Address</label>
          <input id="df-addr" type="text" class="form-control" value="${escapeHtml(dealer?.address || "")}" />
        </div>
        <div class="form-group">
          <label>Notes</label>
          <textarea id="df-notes" class="form-control">${escapeHtml(dealer?.notes || "")}</textarea>
        </div>
        <button type="submit" id="df-save-btn" class="btn btn-primary btn-block">${isEdit ? "Update Dealer" : "Save Dealer"}</button>
      </form>
    `,
    onMount(el, close) {
      el.querySelector("#dealer-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = {
          name: el.querySelector("#df-name").value.trim(),
          business_name: el.querySelector("#df-biz").value.trim(),
          mobile: el.querySelector("#df-mobile").value.trim(),
          address: el.querySelector("#df-addr").value.trim(),
          notes: el.querySelector("#df-notes").value.trim(),
        };
        if (!payload.name) {
          showToast("Dealer name is required.", "error");
          return;
        }
        const btn = el.querySelector("#df-save-btn");
        const restore = setButtonLoading(btn, "Saving...");
        try {
          if (isEdit) {
            const { error } = await ctx.sb.from("dealers").update(payload).eq("id", dealer.id);
            if (error) throw error;
            showToast("Dealer updated successfully.", "success");
          } else {
            const { error } = await ctx.sb.from("dealers").insert(payload);
            if (error) throw error;
            showToast("Dealer added successfully.", "success");
          }
          close();
          if (onSaved) onSaved();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Could not save dealer."), "error");
          restore();
        }
      });
    },
  });
}

function openDealerHistoryModal(dealer, stats) {
  const list = stats?.purchasesList || [];
  const itemsFlat = [];
  list.forEach((p) => {
    (p.purchase_items || []).filter((it) => it.is_active !== false).forEach((it) => {
      itemsFlat.push({
        date: p.purchase_date,
        ref: p.reference_no,
        invoice: p.invoice_number || "-",
        instrument: it.instruments?.name || "Unknown",
        qty: it.quantity,
        price: it.unit_price,
      });
    });
  });

  openModal({
    title: `Dealer History: ${dealer.name}`,
    size: "md",
    bodyHtml: `
      <div class="receipt-meta-grid">
        <div><strong>Dealer:</strong> ${escapeHtml(dealer.name)}</div>
        <div><strong>Business:</strong> ${escapeHtml(dealer.business_name || "-")}</div>
        <div><strong>Mobile:</strong> ${escapeHtml(dealer.mobile || "-")}</div>
        <div><strong>Total Units Purchased:</strong> ${stats?.totalQty || 0}</div>
        <div style="grid-column:1/-1;"><strong>Address:</strong> ${escapeHtml(dealer.address || "-")}</div>
      </div>
      ${itemsFlat.length === 0 ? `<div class="empty-state"><p>No purchases from this dealer yet.</p></div>` : `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr><th>Date</th><th>Ref / Invoice</th><th>Instrument</th><th class="num">Qty</th><th class="num">Price</th></tr>
            </thead>
            <tbody>
              ${itemsFlat.map((r) => `
                <tr>
                  <td>${escapeHtml(formatDate(r.date))}</td>
                  <td>${escapeHtml(r.ref)} / ${escapeHtml(r.invoice)}</td>
                  <td><strong>${escapeHtml(r.instrument)}</strong></td>
                  <td class="num">${r.qty}</td>
                  <td class="num">${escapeHtml(formatCurrency(r.price))}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    `,
  });
}
