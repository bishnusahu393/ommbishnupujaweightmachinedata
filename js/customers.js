import { friendlyErrorMessage } from "./supabase.js";
import {
  escapeHtml,
  formatDate,
  formatCurrency,
  MONTH_SHORT,
  normalizeMobile,
  isValidMobile,
  exportToExcel,
  openModal,
  showToast,
  setButtonLoading,
  refreshIcons,
} from "./utilities.js";

export async function renderCustomers(container, ctx, params = {}) {
  let searchText = "";
  let sortMode = "month_asc"; // 'month_asc' | 'month_desc' | 'name_asc'
  let shopTypes = await ctx.loadShopTypes();

  function getMonthLabel(dateStr) {
    if (!dateStr) return "-";
    const [y, m] = dateStr.split("-").map(Number);
    if (!y || !m) return "-";
    return `${MONTH_SHORT[m - 1] || ""} ${y}`;
  }

  async function renderView() {
    const [{ data: customers }, { data: sales }] = await Promise.all([
      ctx.sb.from("customers").select("*").eq("is_archived", false).order("name", { ascending: true }),
      ctx.sb
        .from("sales")
        .select("id, customer_id, sale_date, receipt_no, payment_status, status, sale_items(quantity, unit_price, is_active, instruments(name))")
        .eq("status", "valid")
        .eq("is_archived", false)
        .order("sale_date", { ascending: false }),
    ]);

    const statsByCustomer = new Map();
    (sales || []).forEach((s) => {
      if (!statsByCustomer.has(s.customer_id)) {
        statsByCustomer.set(s.customer_id, {
          salesList: [],
          totalQty: 0,
          firstDate: s.sale_date,
          lastDate: s.sale_date,
        });
      }
      const st = statsByCustomer.get(s.customer_id);
      st.salesList.push(s);
      if (s.sale_date < st.firstDate) st.firstDate = s.sale_date;
      if (s.sale_date > st.lastDate) st.lastDate = s.sale_date;
      (s.sale_items || []).filter((it) => it.is_active !== false).forEach((it) => {
        st.totalQty += Number(it.quantity || 0);
      });
    });

    const filtered = (customers || [])
      .filter((c) => {
        if (!searchText) return true;
        return `${c.name} ${c.mobile} ${c.shop_type} ${c.address}`.toLowerCase().includes(searchText.toLowerCase());
      })
      .sort((a, b) => {
        const stA = statsByCustomer.get(a.id);
        const stB = statsByCustomer.get(b.id);
        if (sortMode === "name_asc") {
          return (a.name || "").localeCompare(b.name || "");
        }
        if (sortMode === "month_desc") {
          const dA = stA?.lastDate || "";
          const dB = stB?.lastDate || "";
          if (dA !== dB) return dB.localeCompare(dA);
          return (a.name || "").localeCompare(b.name || "");
        }
        // Default: 'month_asc' — arrange chronologically in order of months (Jan -> Dec)
        const dA = stA?.firstDate || "9999-12-31";
        const dB = stB?.firstDate || "9999-12-31";
        if (dA !== dB) return dA.localeCompare(dB);
        return (a.name || "").localeCompare(b.name || "");
      });

    container.innerHTML = `
      <div class="page-header-bar">
        <div>
          <h2>Customer Management</h2>
          <p class="page-subtitle">Manage customers, avoid duplicate mobile records, and view purchase history</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="btn btn-emerald" id="btn-export-customers">
            <i data-lucide="file-spreadsheet"></i> Export Customers
          </button>
          <button type="button" class="btn btn-primary" id="btn-add-customer">
            <i data-lucide="user-plus"></i> Add Customer
          </button>
        </div>
      </div>

      <div class="card">
        <div class="table-toolbar">
          <div class="table-filters">
            <input type="search" id="cust-search" class="form-control" value="${escapeHtml(searchText)}" placeholder="Search by customer name or mobile number..." />
            <select id="cust-sort" class="form-control">
              <option value="month_asc" ${sortMode === "month_asc" ? "selected" : ""}>Order of Months (Jan &rarr; Dec)</option>
              <option value="month_desc" ${sortMode === "month_desc" ? "selected" : ""}>Latest Month First</option>
              <option value="name_asc" ${sortMode === "name_asc" ? "selected" : ""}>Customer Name (A &rarr; Z)</option>
            </select>
          </div>
          <span class="badge badge-violet">${filtered.length} Customers</span>
        </div>

        <div class="table-responsive">
          <table class="data-table mobile-cards">
            <thead>
              <tr>
                <th>Month</th>
                <th>Customer Name</th>
                <th>Mobile Number</th>
                <th>Shop Type</th>
                <th>Address</th>
                <th>First Purchase</th>
                <th>Last Purchase</th>
                <th class="num">Total Qty</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr><td colspan="9"><div class="empty-state"><h4>No customers found</h4><p>Add a customer or complete a sale to create customer records.</p></div></td></tr>
              ` : filtered.map((c) => {
                const st = statsByCustomer.get(c.id);
                const monthLabel = st ? getMonthLabel(st.firstDate) : "-";
                return `
                  <tr>
                    <td data-label="Month"><span class="badge badge-violet">${escapeHtml(monthLabel)}</span></td>
                    <td data-label="Customer Name"><strong>${escapeHtml(c.name)}</strong></td>
                    <td data-label="Mobile">${escapeHtml(c.mobile)}</td>
                    <td data-label="Shop Type"><span class="badge badge-info">${escapeHtml(c.shop_type)}</span></td>
                    <td data-label="Address">${escapeHtml(c.address || "-")}</td>
                    <td data-label="First Purchase">${st ? escapeHtml(formatDate(st.firstDate)) : "-"}</td>
                    <td data-label="Last Purchase">${st ? escapeHtml(formatDate(st.lastDate)) : "-"}</td>
                    <td data-label="Total Qty" class="num"><span class="badge badge-success">${st ? st.totalQty : 0}</span></td>
                    <td data-label="Actions">
                      <div class="table-actions">
                        <button type="button" class="btn btn-cream btn-table" data-view-cust="${c.id}">Profile</button>
                        <button type="button" class="btn btn-outline btn-table" data-edit-cust="${c.id}">Edit</button>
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

    container.querySelector("#cust-search").addEventListener("input", (e) => {
      searchText = e.target.value;
      renderView();
    });

    container.querySelector("#cust-sort").addEventListener("change", (e) => {
      sortMode = e.target.value;
      renderView();
    });

    container.querySelector("#btn-add-customer").addEventListener("click", () => {
      openCustomerFormModal(ctx, null, shopTypes, customers || [], () => renderView());
    });

    container.querySelector("#btn-export-customers").addEventListener("click", () => {
      exportToExcel(
        [{
          sheetName: "Customers",
          rows: filtered.map((c) => {
            const st = statsByCustomer.get(c.id);
            return {
              "Customer Name": c.name,
              "Mobile Number": c.mobile,
              "Shop Type": c.shop_type,
              Address: c.address,
              "First Purchase Date": st ? formatDate(st.firstDate) : "-",
              "Last Purchase Date": st ? formatDate(st.lastDate) : "-",
              "Total Instruments Purchased": st ? st.totalQty : 0,
            };
          }),
        }],
        "Customers_List.xlsx"
      );
    });

    container.querySelectorAll("[data-view-cust]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cust = (customers || []).find((x) => x.id === btn.dataset.viewCust);
        if (cust) openCustomerProfileModal(cust, statsByCustomer.get(cust.id));
      });
    });

    container.querySelectorAll("[data-edit-cust]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cust = (customers || []).find((x) => x.id === btn.dataset.editCust);
        if (cust) openCustomerFormModal(ctx, cust, shopTypes, customers || [], () => renderView());
      });
    });

    if (params.customerId) {
      const target = (customers || []).find((x) => x.id === params.customerId);
      params.customerId = null;
      if (target) openCustomerProfileModal(target, statsByCustomer.get(target.id));
    }

    refreshIcons(container);
  }

  await renderView();
}

function openCustomerFormModal(ctx, customer, shopTypes, existingCustomers, onSaved) {
  const isEdit = Boolean(customer);
  openModal({
    title: isEdit ? `Edit Customer: ${customer.name}` : "Add New Customer",
    size: "sm",
    bodyHtml: `
      <form id="cust-form" class="form-stack">
        <div class="form-group">
          <label>Customer Name <span class="required-star">*</span></label>
          <input id="cf-name" type="text" class="form-control" value="${escapeHtml(customer?.name || "")}" required />
        </div>
        <div class="form-group">
          <label>Mobile Number <span class="required-star">*</span></label>
          <input id="cf-mobile" type="tel" class="form-control" value="${escapeHtml(customer?.mobile || "")}" required />
        </div>
        <div class="form-group">
          <label>Shop / Business Type <span class="required-star">*</span></label>
          <select id="cf-shop" class="form-control">
            ${shopTypes.map((st) => `<option value="${escapeHtml(st.name)}" ${customer?.shop_type === st.name ? "selected" : ""}>${escapeHtml(st.name)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label>Complete Address <span class="required-star">*</span></label>
          <textarea id="cf-addr" class="form-control" required>${escapeHtml(customer?.address || "")}</textarea>
        </div>
        <button type="submit" id="cf-save-btn" class="btn btn-primary btn-block">${isEdit ? "Update Customer" : "Save Customer"}</button>
      </form>
    `,
    onMount(el, close) {
      el.querySelector("#cust-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = el.querySelector("#cf-name").value.trim();
        const mobile = normalizeMobile(el.querySelector("#cf-mobile").value);
        const shopType = el.querySelector("#cf-shop").value;
        const address = el.querySelector("#cf-addr").value.trim();

        if (!isValidMobile(mobile)) {
          showToast("Please enter a valid 10-digit mobile number.", "error");
          return;
        }
        const duplicate = existingCustomers.find(
          (c) => normalizeMobile(c.mobile) === mobile && (!isEdit || c.id !== customer.id)
        );
        if (duplicate) {
          showToast(`A customer with mobile ${mobile} already exists (${duplicate.name}).`, "error");
          return;
        }

        const btn = el.querySelector("#cf-save-btn");
        const restore = setButtonLoading(btn, "Saving...");
        try {
          if (isEdit) {
            const { error } = await ctx.sb
              .from("customers")
              .update({ name, mobile, shop_type: shopType, address })
              .eq("id", customer.id);
            if (error) throw error;
            showToast("Customer updated successfully.", "success");
          } else {
            const { error } = await ctx.sb
              .from("customers")
              .insert({ name, mobile, shop_type: shopType, address });
            if (error) throw error;
            showToast("Customer added successfully.", "success");
          }
          close();
          if (onSaved) onSaved();
        } catch (err) {
          showToast(friendlyErrorMessage(err, "Could not save customer."), "error");
          restore();
        }
      });
    },
  });
}

function openCustomerProfileModal(cust, stats) {
  const salesList = stats?.salesList || [];
  const profileHtml = `
    <div class="receipt-meta-grid">
      <div><strong>Name:</strong> ${escapeHtml(cust.name)}</div>
      <div><strong>Mobile:</strong> ${escapeHtml(cust.mobile)}</div>
      <div><strong>Shop Type:</strong> ${escapeHtml(cust.shop_type)}</div>
      <div><strong>Last Purchase:</strong> ${stats ? escapeHtml(formatDate(stats.lastDate)) : "Never"}</div>
      <div style="grid-column:1/-1;"><strong>Address:</strong> ${escapeHtml(cust.address || "-")}</div>
      <div><strong>Total Sales:</strong> ${salesList.length}</div>
      <div><strong>Total Scales Purchased:</strong> ${stats?.totalQty || 0}</div>
    </div>
    ${salesList.length === 0 ? `<div class="empty-state"><p>No purchases made by this customer yet.</p></div>` : `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr><th>Date</th><th>Receipt</th><th>Instruments</th><th class="num">Qty</th><th>Payment</th></tr>
          </thead>
          <tbody>
            ${salesList.map((s) => {
              const activeItems = (s.sale_items || []).filter((it) => it.is_active !== false);
              const qty = activeItems.reduce((sum, it) => sum + it.quantity, 0);
              const itemsDesc = activeItems.map((it) => `${it.instruments?.name || "Scale"} (${it.quantity})`).join(", ");
              return `
                <tr>
                  <td>${escapeHtml(formatDate(s.sale_date))}</td>
                  <td>${escapeHtml(s.receipt_no)}</td>
                  <td>${escapeHtml(itemsDesc)}</td>
                  <td class="num">${qty}</td>
                  <td><span class="badge ${s.payment_status === "Paid" ? "badge-success" : "badge-warning"}">${escapeHtml(s.payment_status)}</span></td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `}
  `;

  openModal({
    title: `Customer Profile: ${cust.name}`,
    size: "md",
    bodyHtml: `
      ${profileHtml}
      <div class="modal-footer no-print" style="margin-top:16px; padding:12px 0 0; background:transparent;">
        <button type="button" class="btn btn-outline" id="print-cust-profile-btn">
          <i data-lucide="printer"></i> Print Customer Details
        </button>
      </div>
    `,
    onMount(el) {
      el.querySelector("#print-cust-profile-btn").addEventListener("click", () => {
        const printRoot = document.getElementById("print-root");
        printRoot.innerHTML = `<h2>Customer Profile: ${escapeHtml(cust.name)}</h2>${profileHtml}`;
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
