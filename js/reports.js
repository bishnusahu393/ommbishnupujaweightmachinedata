import {
  escapeHtml,
  formatDate,
  formatMonthYear,
  formatCurrency,
  buildMonthYearOptions,
  getMonthDateBounds,
  exportToExcel,
  exportToPDF,
  refreshIcons,
} from "./utilities.js";

export async function renderReports(container, ctx) {
  const now = new Date();
  let selectedYear = now.getFullYear();
  let selectedMonth = now.getMonth() + 1;
  let activeTab = "all"; // 'all' | 'purchases' | 'sales'
  let purSearch = "";
  let saleSearch = "";
  let saleShopFilter = "";

  async function renderView() {
    const { monthOpts, yearOpts } = buildMonthYearOptions(selectedYear, selectedMonth);
    const { start, end } = getMonthDateBounds(selectedYear, selectedMonth);
    const periodLabel = formatMonthYear(selectedYear, selectedMonth);

    const [allData, { data: purchases }, { data: sales }, shopTypes] = await Promise.all([
      ctx.loadMonthlyInventory(selectedYear, selectedMonth),
      ctx.sb
        .from("purchases")
        .select("*, purchase_items(quantity, unit_price, is_active, instruments(name))")
        .eq("status", "valid")
        .gte("purchase_date", start)
        .lte("purchase_date", end)
        .order("purchase_date", { ascending: true }),
      ctx.sb
        .from("sales")
        .select("*, sale_items(quantity, unit_price, is_active, instruments(name))")
        .eq("status", "valid")
        .gte("sale_date", start)
        .lte("sale_date", end)
        .order("sale_date", { ascending: true }),
      ctx.loadShopTypes(),
    ]);

    const purchaseFlat = [];
    (purchases || []).forEach((p) => {
      (p.purchase_items || []).filter((it) => it.is_active !== false).forEach((it) => {
        purchaseFlat.push({
          date: p.purchase_date,
          instrument: it.instruments?.name || "Unknown",
          quantity: it.quantity,
          dealer: p.dealer_name,
          invoice: p.invoice_number || "-",
          price: it.unit_price,
        });
      });
    });

    const salesFlat = [];
    (sales || []).forEach((s) => {
      (s.sale_items || []).filter((it) => it.is_active !== false).forEach((it) => {
        salesFlat.push({
          date: s.sale_date,
          customer: s.customer_name,
          mobile: s.customer_mobile,
          address: s.customer_address || "-",
          shopType: s.shop_type,
          instrument: it.instruments?.name || "Unknown",
          quantity: it.quantity,
          price: it.unit_price,
          payment: s.payment_status,
        });
      });
    });

    const filteredPur = purchaseFlat.filter((r) => {
      if (!purSearch) return true;
      return `${r.instrument} ${r.dealer} ${r.invoice}`.toLowerCase().includes(purSearch.toLowerCase());
    });

    const filteredSales = salesFlat.filter((r) => {
      if (saleShopFilter && r.shopType !== saleShopFilter) return false;
      if (!saleSearch) return true;
      return `${r.customer} ${r.mobile} ${r.instrument} ${r.address} ${r.shopType}`.toLowerCase().includes(saleSearch.toLowerCase());
    });

    const allTotals = allData.reduce(
      (acc, r) => {
        acc.prev += Number(r.opening_stock || 0);
        acc.pur += Number(r.purchased || 0);
        acc.avail += Number(r.total_available || 0);
        acc.sold += Number(r.sold || 0);
        acc.unsold += Number(r.closing_stock || 0);
        return acc;
      },
      { prev: 0, pur: 0, avail: 0, sold: 0, unsold: 0 }
    );

    container.innerHTML = `
      <div class="page-header-bar no-print">
        <div>
          <h2>Monthly Business Reports</h2>
          <p class="page-subtitle">Accurate historical &amp; monthly stock summary, purchase data, and sales data</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="btn btn-emerald" id="rep-export-excel">
            <i data-lucide="file-spreadsheet"></i> Export Excel
          </button>
          <button type="button" class="btn btn-violet" id="rep-export-pdf">
            <i data-lucide="file-text"></i> Download PDF
          </button>
          <button type="button" class="btn btn-outline" id="rep-print">
            <i data-lucide="printer"></i> Print Report
          </button>
        </div>
      </div>

      <div class="filter-bar no-print">
        <label for="rep-month">Select Month &amp; Year:</label>
        <select id="rep-month" class="form-control" style="width:auto; min-height:40px;">${monthOpts}</select>
        <select id="rep-year" class="form-control" style="width:auto; min-height:40px;">${yearOpts}</select>
        <button type="button" class="btn btn-cream btn-sm" id="rep-export-all-3-sheets">
          <i data-lucide="layers"></i> Export Complete 3-Tab Excel Workbook
        </button>
      </div>

      <div class="tabs-bar no-print">
        <button type="button" class="tab-btn ${activeTab === "all" ? "active" : ""}" data-tab="all">
          ALL DATA (${allData.length})
        </button>
        <button type="button" class="tab-btn ${activeTab === "purchases" ? "active" : ""}" data-tab="purchases">
          PURCHASE DATA (${purchaseFlat.length})
        </button>
        <button type="button" class="tab-btn ${activeTab === "sales" ? "active" : ""}" data-tab="sales">
          SALES DATA (${salesFlat.length})
        </button>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">
            <i data-lucide="bar-chart-3"></i>
            ${activeTab === "all" ? `All Data - Stock Summary (${escapeHtml(periodLabel)})` :
              activeTab === "purchases" ? `Purchase Data (${escapeHtml(periodLabel)})` :
              `Sales Data (${escapeHtml(periodLabel)})`}
          </h3>
        </div>

        ${activeTab === "all" ? `
          <div class="table-responsive">
            <table class="data-table mobile-cards">
              <thead>
                <tr>
                  <th>Instrument Name</th>
                  <th class="num">Previous Month Unsold Stock</th>
                  <th class="num">Brought This Month</th>
                  <th class="num">Total Available Quantity</th>
                  <th class="num">Sold This Month</th>
                  <th class="num">Total Unsold Stock</th>
                </tr>
              </thead>
              <tbody>
                ${allData.map((r) => `
                  <tr>
                    <td data-label="Instrument Name"><strong>${escapeHtml(r.instrument_name)}</strong>${!r.is_active ? ` <span class="badge badge-neutral">Inactive</span>` : ""}</td>
                    <td data-label="Prev Month Unsold" class="num">${r.opening_stock}</td>
                    <td data-label="Brought This Month" class="num">${r.purchased}</td>
                    <td data-label="Total Available" class="num"><strong>${r.total_available}</strong></td>
                    <td data-label="Sold This Month" class="num">${r.sold}</td>
                    <td data-label="Total Unsold Stock" class="num"><span class="badge ${r.closing_stock > 0 ? "badge-success" : "badge-neutral"}">${r.closing_stock}</span></td>
                  </tr>
                `).join("")}
              </tbody>
              <tfoot>
                <tr>
                  <td>TOTAL</td>
                  <td class="num">${allTotals.prev}</td>
                  <td class="num">${allTotals.pur}</td>
                  <td class="num">${allTotals.avail}</td>
                  <td class="num">${allTotals.sold}</td>
                  <td class="num">${allTotals.unsold}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ` : activeTab === "purchases" ? `
          <div class="table-toolbar no-print">
            <div class="table-filters">
              <input type="search" id="rep-pur-search" class="form-control" value="${escapeHtml(purSearch)}" placeholder="Search instrument, dealer, invoice..." />
            </div>
            <span class="badge badge-info">Total Qty: ${filteredPur.reduce((s, r) => s + r.quantity, 0)}</span>
          </div>
          <div class="table-responsive">
            <table class="data-table mobile-cards">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Instrument Name</th>
                  <th class="num">Quantity</th>
                  <th>Dealer Name</th>
                  <th>Invoice Number</th>
                  <th class="num">Purchase Price</th>
                </tr>
              </thead>
              <tbody>
                ${filteredPur.length === 0 ? `
                  <tr><td colspan="6"><div class="empty-state"><h4>No purchases in ${escapeHtml(periodLabel)}</h4></div></td></tr>
                ` : filteredPur.map((r) => `
                  <tr>
                    <td data-label="Date">${escapeHtml(formatDate(r.date))}</td>
                    <td data-label="Instrument Name"><strong>${escapeHtml(r.instrument)}</strong></td>
                    <td data-label="Quantity" class="num">${r.quantity}</td>
                    <td data-label="Dealer Name">${escapeHtml(r.dealer)}</td>
                    <td data-label="Invoice Number">${escapeHtml(r.invoice)}</td>
                    <td data-label="Purchase Price" class="num">${escapeHtml(formatCurrency(r.price))}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="table-toolbar no-print">
            <div class="table-filters">
              <input type="search" id="rep-sale-search" class="form-control" value="${escapeHtml(saleSearch)}" placeholder="Search customer, mobile, instrument..." />
              <select id="rep-sale-shop" class="form-control">
                <option value="">All Shop Types</option>
                ${shopTypes.map((st) => `<option value="${escapeHtml(st.name)}" ${saleShopFilter === st.name ? "selected" : ""}>${escapeHtml(st.name)}</option>`).join("")}
              </select>
            </div>
            <span class="badge badge-peach">Total Sold Qty: ${filteredSales.reduce((s, r) => s + r.quantity, 0)}</span>
          </div>
          <div class="table-responsive">
            <table class="data-table mobile-cards">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Customer Name</th>
                  <th>Mobile Number</th>
                  <th>Address</th>
                  <th>Shop Type</th>
                  <th>Instrument Name</th>
                  <th class="num">Sale Quantity</th>
                  <th class="num">Selling Price</th>
                  <th>Payment Status</th>
                </tr>
              </thead>
              <tbody>
                ${filteredSales.length === 0 ? `
                  <tr><td colspan="9"><div class="empty-state"><h4>No sales in ${escapeHtml(periodLabel)}</h4></div></td></tr>
                ` : filteredSales.map((r) => `
                  <tr>
                    <td data-label="Date">${escapeHtml(formatDate(r.date))}</td>
                    <td data-label="Customer Name"><strong>${escapeHtml(r.customer)}</strong></td>
                    <td data-label="Mobile">${escapeHtml(r.mobile)}</td>
                    <td data-label="Address">${escapeHtml(r.address)}</td>
                    <td data-label="Shop Type">${escapeHtml(r.shopType)}</td>
                    <td data-label="Instrument">${escapeHtml(r.instrument)}</td>
                    <td data-label="Sale Qty" class="num">${r.quantity}</td>
                    <td data-label="Selling Price" class="num">${escapeHtml(formatCurrency(r.price))}</td>
                    <td data-label="Payment"><span class="badge ${r.payment === "Paid" ? "badge-success" : r.payment === "Partial" ? "badge-warning" : "badge-danger"}">${escapeHtml(r.payment)}</span></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    container.querySelector("#rep-month").addEventListener("change", (e) => {
      selectedMonth = Number(e.target.value);
      renderView();
    });
    container.querySelector("#rep-year").addEventListener("change", (e) => {
      selectedYear = Number(e.target.value);
      renderView();
    });
    container.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.dataset.tab;
        renderView();
      });
    });

    container.querySelector("#rep-pur-search")?.addEventListener("input", (e) => {
      purSearch = e.target.value;
      renderView();
    });
    container.querySelector("#rep-sale-search")?.addEventListener("input", (e) => {
      saleSearch = e.target.value;
      renderView();
    });
    container.querySelector("#rep-sale-shop")?.addEventListener("change", (e) => {
      saleShopFilter = e.target.value;
      renderView();
    });

    const slug = periodLabel.replace(/\s+/g, "_");
    const buildAllSheet = () => [
      ...allData.map((r) => ({
        "Instrument Name": r.instrument_name,
        "Previous Month Unsold Stock": r.opening_stock,
        "Brought This Month": r.purchased,
        "Total Available Quantity": r.total_available,
        "Sold This Month": r.sold,
        "Total Unsold Stock": r.closing_stock,
      })),
      {
        "Instrument Name": "TOTAL",
        "Previous Month Unsold Stock": allTotals.prev,
        "Brought This Month": allTotals.pur,
        "Total Available Quantity": allTotals.avail,
        "Sold This Month": allTotals.sold,
        "Total Unsold Stock": allTotals.unsold,
      },
    ];
    const buildPurSheet = () =>
      filteredPur.map((r) => ({
        Date: formatDate(r.date),
        "Instrument Name": r.instrument,
        Quantity: r.quantity,
        "Dealer Name": r.dealer,
        "Invoice Number": r.invoice,
        "Purchase Price": r.price ?? "",
      }));
    const buildSaleSheet = () =>
      filteredSales.map((r) => ({
        Date: formatDate(r.date),
        "Customer Name": r.customer,
        "Mobile Number": r.mobile,
        Address: r.address,
        "Shop Type": r.shopType,
        "Instrument Name": r.instrument,
        "Sale Quantity": r.quantity,
        "Selling Price": r.price ?? "",
        "Payment Status": r.payment,
      }));

    container.querySelector("#rep-export-excel").addEventListener("click", () => {
      if (activeTab === "all") {
        exportToExcel([{ sheetName: "All Data", rows: buildAllSheet() }], `All_Data_${slug}.xlsx`);
      } else if (activeTab === "purchases") {
        exportToExcel([{ sheetName: "Purchase Data", rows: buildPurSheet() }], `Purchase_Data_${slug}.xlsx`);
      } else {
        exportToExcel([{ sheetName: "Sales Data", rows: buildSaleSheet() }], `Sales_Data_${slug}.xlsx`);
      }
    });

    container.querySelector("#rep-export-all-3-sheets").addEventListener("click", () => {
      exportToExcel(
        [
          { sheetName: "All Data", rows: buildAllSheet() },
          { sheetName: "Purchase Data", rows: buildPurSheet() },
          { sheetName: "Sales Data", rows: buildSaleSheet() },
        ],
        `Monthly_Report_${slug}.xlsx`
      );
    });

    container.querySelector("#rep-export-pdf").addEventListener("click", () => {
      if (activeTab === "all") {
        exportToPDF({
          business: ctx.businessSettings,
          title: "Monthly Stock Summary (All Data)",
          periodLabel,
          summaryText: `Total Opening: ${allTotals.prev} | Purchased: ${allTotals.pur} | Sold: ${allTotals.sold} | Closing: ${allTotals.unsold}`,
          columns: ["Instrument", "Prev Unsold", "Brought", "Total Avail", "Sold", "Total Unsold"],
          rows: [
            ...allData.map((r) => [r.instrument_name, r.opening_stock, r.purchased, r.total_available, r.sold, r.closing_stock]),
            ["TOTAL", allTotals.prev, allTotals.pur, allTotals.avail, allTotals.sold, allTotals.unsold],
          ],
          filename: `All_Data_${slug}.pdf`,
        });
      } else if (activeTab === "purchases") {
        const qtySum = filteredPur.reduce((s, r) => s + r.quantity, 0);
        exportToPDF({
          business: ctx.businessSettings,
          title: "Monthly Purchase Data Report",
          periodLabel,
          summaryText: `Total Purchased Units: ${qtySum}`,
          columns: ["Date", "Instrument", "Qty", "Dealer", "Invoice", "Price"],
          rows: filteredPur.map((r) => [formatDate(r.date), r.instrument, r.quantity, r.dealer, r.invoice, formatCurrency(r.price)]),
          filename: `Purchase_Data_${slug}.pdf`,
        });
      } else {
        const qtySum = filteredSales.reduce((s, r) => s + r.quantity, 0);
        exportToPDF({
          business: ctx.businessSettings,
          title: "Monthly Sales Data Report",
          periodLabel,
          summaryText: `Total Sold Units: ${qtySum}`,
          orientation: "landscape",
          columns: ["Date", "Customer", "Mobile", "Shop Type", "Instrument", "Qty", "Price", "Payment"],
          rows: filteredSales.map((r) => [
            formatDate(r.date), r.customer, r.mobile, r.shopType, r.instrument, r.quantity, formatCurrency(r.price), r.payment
          ]),
          filename: `Sales_Data_${slug}.pdf`,
        });
      }
    });

    container.querySelector("#rep-print").addEventListener("click", () => window.print());
    refreshIcons(container);
  }

  await renderView();
}
