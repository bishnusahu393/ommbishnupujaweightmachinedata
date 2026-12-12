import {
  escapeHtml,
  formatDate,
  formatLongDate,
  formatMonthYear,
  formatCurrency,
  buildMonthYearOptions,
  getMonthDateBounds,
  MONTH_SHORT,
  refreshIcons,
} from "./utilities.js";

let chartInstances = [];

function destroyCharts() {
  chartInstances.forEach((c) => {
    try { c.destroy(); } catch {}
  });
  chartInstances = [];
}

export async function renderDashboard(container, ctx, params = {}) {
  const now = new Date();
  let selectedYear = Number(params.year || now.getFullYear());
  let selectedMonth = Number(params.month || now.getMonth() + 1);

  async function renderContent() {
    destroyCharts();
    const { monthOpts, yearOpts } = buildMonthYearOptions(selectedYear, selectedMonth);
    const { start: monthStart, end: monthEnd } = getMonthDateBounds(selectedYear, selectedMonth);
    const yearStart = `${selectedYear}-01-01`;
    const yearEnd = `${selectedYear}-12-31`;
    const threshold = Number(ctx.businessSettings?.low_stock_threshold ?? 5);

    const [
      monthlyInventory,
      { data: yearSales },
      { data: yearPurchases },
      { count: customerCount },
      { data: recentSales },
      { data: recentPurchases },
      { data: recentCustomers },
    ] = await Promise.all([
      ctx.loadMonthlyInventory(selectedYear, selectedMonth),
      ctx.sb
        .from("sales")
        .select("id, sale_date, customer_name, payment_status, sale_items(quantity, unit_price, is_active, instrument_id, instruments(name))")
        .eq("status", "valid")
        .eq("is_archived", false)
        .gte("sale_date", yearStart)
        .lte("sale_date", yearEnd)
        .order("sale_date", { ascending: false }),
      ctx.sb
        .from("purchases")
        .select("id, purchase_date, dealer_name, purchase_items(quantity, unit_price, is_active, instrument_id, instruments(name))")
        .eq("status", "valid")
        .eq("is_archived", false)
        .gte("purchase_date", yearStart)
        .lte("purchase_date", yearEnd)
        .order("purchase_date", { ascending: false }),
      ctx.sb.from("customers").select("id", { count: "exact", head: true }).eq("is_archived", false),
      ctx.sb
        .from("sales")
        .select("id, receipt_no, sale_date, customer_name, shop_type, payment_status, sale_items(quantity, is_active, instruments(name))")
        .eq("status", "valid")
        .eq("is_archived", false)
        .order("sale_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5),
      ctx.sb
        .from("purchases")
        .select("id, reference_no, purchase_date, dealer_name, purchase_items(quantity, is_active, instruments(name))")
        .eq("status", "valid")
        .eq("is_archived", false)
        .order("purchase_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5),
      ctx.sb
        .from("customers")
        .select("id, name, mobile, shop_type, created_at")
        .eq("is_archived", false)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    const activeInventory = monthlyInventory.filter((r) => r.is_active);
    const totalAvailableStock = activeInventory.reduce((s, r) => s + Number(r.closing_stock || 0), 0);
    const totalSoldMonth = monthlyInventory.reduce((s, r) => s + Number(r.sold || 0), 0);
    const totalPurchasedMonth = monthlyInventory.reduce((s, r) => s + Number(r.purchased || 0), 0);
    const lowStockList = activeInventory
      .filter((r) => Number(r.closing_stock || 0) <= threshold)
      .sort((a, b) => a.closing_stock - b.closing_stock);

    // Compute monthly series for charts
    const monthlySoldSeries = new Array(12).fill(0);
    const monthlyPurSeries = new Array(12).fill(0);
    const instSalesMap = new Map();

    (yearSales || []).forEach((s) => {
      const m = Number(s.sale_date.split("-")[1]) - 1;
      const inSelectedMonth = s.sale_date >= monthStart && s.sale_date <= monthEnd;
      (s.sale_items || []).filter((it) => it.is_active !== false).forEach((it) => {
        const qty = Number(it.quantity || 0);
        if (m >= 0 && m < 12) monthlySoldSeries[m] += qty;
        if (inSelectedMonth) {
          const name = it.instruments?.name || "Unknown";
          instSalesMap.set(name, (instSalesMap.get(name) || 0) + qty);
        }
      });
    });

    (yearPurchases || []).forEach((p) => {
      const m = Number(p.purchase_date.split("-")[1]) - 1;
      (p.purchase_items || []).filter((it) => it.is_active !== false).forEach((it) => {
        const qty = Number(it.quantity || 0);
        if (m >= 0 && m < 12) monthlyPurSeries[m] += qty;
      });
    });

    const topSelling = Array.from(instSalesMap.entries())
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);

    const ownerName = ctx.profile?.full_name || "Owner";

    container.innerHTML = `
      <section class="welcome-banner">
        <div>
          <h2>Namaste, ${escapeHtml(ownerName)}!</h2>
          <p>${escapeHtml(formatLongDate(new Date()))} &bull; Showing summary for <strong>${escapeHtml(formatMonthYear(selectedYear, selectedMonth))}</strong></p>
        </div>
        <div class="welcome-actions">
          <button type="button" class="btn btn-secondary" data-dash-nav="new-sale">
            <i data-lucide="shopping-bag"></i> Record New Sale
          </button>
          <button type="button" class="btn btn-gold" data-dash-nav="purchases">
            <i data-lucide="package-plus"></i> Add Purchase
          </button>
        </div>
      </section>

      <section class="quick-actions-grid">
        <button type="button" class="quick-action-tile" data-dash-nav="new-sale">
          <span class="quick-action-icon" style="background: var(--peach); color: var(--orange-dark);"><i data-lucide="shopping-bag"></i></span>
          <div>
            <div>Add New Sale</div>
            <small style="color:var(--muted); font-weight:400;">Sell scales &amp; print receipt</small>
          </div>
        </button>
        <button type="button" class="quick-action-tile" data-dash-nav="purchases">
          <span class="quick-action-icon" style="background: var(--light-yellow); color: var(--brown);"><i data-lucide="package-plus"></i></span>
          <div>
            <div>Add Purchase</div>
            <small style="color:var(--muted); font-weight:400;">Add dealer stock</small>
          </div>
        </button>
        <button type="button" class="quick-action-tile" data-dash-nav="inventory">
          <span class="quick-action-icon" style="background: var(--mint); color: #065F46;"><i data-lucide="boxes"></i></span>
          <div>
            <div>Check Stock</div>
            <small style="color:var(--muted); font-weight:400;">Available inventory</small>
          </div>
        </button>
        <button type="button" class="quick-action-tile" data-dash-nav="reports">
          <span class="quick-action-icon" style="background: var(--lavender); color: var(--violet);"><i data-lucide="file-spreadsheet"></i></span>
          <div>
            <div>Monthly Report</div>
            <small style="color:var(--muted); font-weight:400;">Excel, PDF &amp; Print</small>
          </div>
        </button>
      </section>

      <section class="filter-bar">
        <label for="dash-month-select"><i data-lucide="calendar" style="width:16px;height:16px;vertical-align:middle;"></i> Filter Month &amp; Year:</label>
        <select id="dash-month-select" class="form-control" style="width:auto; min-height:40px;">${monthOpts}</select>
        <select id="dash-year-select" class="form-control" style="width:auto; min-height:40px;">${yearOpts}</select>
      </section>

      <section class="kpi-grid">
        <div class="kpi-card kpi-mint" data-dash-nav="inventory">
          <div>
            <div class="kpi-label">Total Available Stock</div>
            <div class="kpi-value">${totalAvailableStock}</div>
            <div class="kpi-hint">Closing units in ${escapeHtml(MONTH_SHORT[selectedMonth - 1])}</div>
          </div>
          <div class="kpi-icon"><i data-lucide="boxes"></i></div>
        </div>

        <div class="kpi-card kpi-peach" data-dash-nav="new-sale">
          <div>
            <div class="kpi-label">Total Sold This Month</div>
            <div class="kpi-value">${totalSoldMonth}</div>
            <div class="kpi-hint">Units sold in ${escapeHtml(formatMonthYear(selectedYear, selectedMonth))}</div>
          </div>
          <div class="kpi-icon"><i data-lucide="trending-up"></i></div>
        </div>

        <div class="kpi-card kpi-blue" data-dash-nav="purchases">
          <div>
            <div class="kpi-label">Total Purchased This Month</div>
            <div class="kpi-value">${totalPurchasedMonth}</div>
            <div class="kpi-hint">Units bought in ${escapeHtml(formatMonthYear(selectedYear, selectedMonth))}</div>
          </div>
          <div class="kpi-icon"><i data-lucide="package-check"></i></div>
        </div>

        <div class="kpi-card kpi-lavender" data-dash-nav="customers">
          <div>
            <div class="kpi-label">Total Customers</div>
            <div class="kpi-value">${customerCount ?? 0}</div>
            <div class="kpi-hint">Saved customer profiles</div>
          </div>
          <div class="kpi-icon"><i data-lucide="users"></i></div>
        </div>

        <div class="kpi-card kpi-yellow" data-dash-nav="instruments">
          <div>
            <div class="kpi-label">Total Instruments</div>
            <div class="kpi-value">${activeInventory.length}</div>
            <div class="kpi-hint">Active scale models</div>
          </div>
          <div class="kpi-icon"><i data-lucide="scale"></i></div>
        </div>

        <div class="kpi-card kpi-pink" data-dash-nav="inventory">
          <div>
            <div class="kpi-label">Low Stock Instruments</div>
            <div class="kpi-value">${lowStockList.length}</div>
            <div class="kpi-hint">At or below ${threshold} units</div>
          </div>
          <div class="kpi-icon"><i data-lucide="alert-triangle"></i></div>
        </div>
      </section>

      <section class="charts-grid">
        <div class="chart-card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="bar-chart-2"></i> Monthly Sales (${selectedYear})</h3>
          </div>
          <div class="chart-box"><canvas id="chart-monthly-sales"></canvas></div>
        </div>

        <div class="chart-card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="package"></i> Monthly Purchases (${selectedYear})</h3>
          </div>
          <div class="chart-box"><canvas id="chart-monthly-purchases"></canvas></div>
        </div>

        <div class="chart-card chart-wide">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="git-compare"></i> Sales vs Purchase Comparison (${selectedYear})</h3>
          </div>
          <div class="chart-box"><canvas id="chart-sales-vs-purchase"></canvas></div>
        </div>

        <div class="chart-card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="pie-chart"></i> Instrument-wise Sales (${escapeHtml(MONTH_SHORT[selectedMonth - 1])} ${selectedYear})</h3>
          </div>
          <div class="chart-box"><canvas id="chart-instrument-sales"></canvas></div>
        </div>

        <div class="chart-card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="layers"></i> Available Stock Distribution</h3>
          </div>
          <div class="chart-box"><canvas id="chart-stock-dist"></canvas></div>
        </div>
      </section>

      <section class="dashboard-lists-grid">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="alert-triangle"></i> Low Stock Alerts</h3>
            <button type="button" class="btn btn-outline btn-sm" data-dash-nav="purchases">Restock</button>
          </div>
          <div class="mini-list">
            ${lowStockList.length === 0 ? `<div class="empty-state" style="padding:20px;"><p style="margin:0;">All active instruments are well-stocked!</p></div>` : lowStockList.slice(0, 6).map((item) => `
              <div class="mini-list-item alert-item">
                <div>
                  <div class="mini-list-title">${escapeHtml(item.instrument_name)}</div>
                  <div class="mini-list-sub">Threshold: ${threshold} units</div>
                </div>
                <span class="badge ${item.closing_stock === 0 ? "badge-danger" : "badge-warning"}">${item.closing_stock} left</span>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="award"></i> Top Selling Instruments (${escapeHtml(MONTH_SHORT[selectedMonth - 1])})</h3>
          </div>
          <div class="mini-list">
            ${topSelling.length === 0 ? `<div class="empty-state" style="padding:20px;"><p style="margin:0;">No sales recorded in ${escapeHtml(formatMonthYear(selectedYear, selectedMonth))} yet.</p></div>` : topSelling.map((it, idx) => `
              <div class="mini-list-item">
                <div>
                  <div class="mini-list-title">#${idx + 1} ${escapeHtml(it.name)}</div>
                </div>
                <span class="badge badge-success">${it.qty} sold</span>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="shopping-bag"></i> Recent Sales</h3>
            <button type="button" class="btn btn-outline btn-sm" data-dash-nav="new-sale">View All</button>
          </div>
          <div class="mini-list">
            ${(recentSales || []).length === 0 ? `<div class="empty-state" style="padding:20px;"><p style="margin:0;">No sales recorded yet.</p></div>` : recentSales.map((s) => {
              const activeItems = (s.sale_items || []).filter((i) => i.is_active !== false);
              const totalQty = activeItems.reduce((acc, i) => acc + i.quantity, 0);
              const names = activeItems.map((i) => i.instruments?.name).filter(Boolean).join(", ");
              return `
                <div class="mini-list-item">
                  <div>
                    <div class="mini-list-title">${escapeHtml(s.customer_name)} &bull; ${totalQty} unit(s)</div>
                    <div class="mini-list-sub">${escapeHtml(formatDate(s.sale_date))} &bull; ${escapeHtml(names || s.receipt_no)}</div>
                  </div>
                  <span class="badge ${s.payment_status === "Paid" ? "badge-success" : s.payment_status === "Partial" ? "badge-warning" : "badge-danger"}">${escapeHtml(s.payment_status)}</span>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="truck"></i> Recent Purchases</h3>
            <button type="button" class="btn btn-outline btn-sm" data-dash-nav="purchases">View All</button>
          </div>
          <div class="mini-list">
            ${(recentPurchases || []).length === 0 ? `<div class="empty-state" style="padding:20px;"><p style="margin:0;">No purchases recorded yet.</p></div>` : recentPurchases.map((p) => {
              const activeItems = (p.purchase_items || []).filter((i) => i.is_active !== false);
              const totalQty = activeItems.reduce((acc, i) => acc + i.quantity, 0);
              const names = activeItems.map((i) => i.instruments?.name).filter(Boolean).join(", ");
              return `
                <div class="mini-list-item">
                  <div>
                    <div class="mini-list-title">${escapeHtml(p.dealer_name)} &bull; +${totalQty} unit(s)</div>
                    <div class="mini-list-sub">${escapeHtml(formatDate(p.purchase_date))} &bull; ${escapeHtml(names || p.reference_no)}</div>
                  </div>
                  <span class="badge badge-info">${escapeHtml(p.reference_no)}</span>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="card" style="grid-column: 1 / -1;">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="user-plus"></i> Recent Customers</h3>
            <button type="button" class="btn btn-outline btn-sm" data-dash-nav="customers">Manage Customers</button>
          </div>
          <div class="mini-list">
            ${(recentCustomers || []).length === 0 ? `<div class="empty-state" style="padding:20px;"><p style="margin:0;">No customers saved yet.</p></div>` : recentCustomers.map((c) => `
              <div class="mini-list-item">
                <div>
                  <div class="mini-list-title">${escapeHtml(c.name)} (${escapeHtml(c.mobile)})</div>
                  <div class="mini-list-sub">${escapeHtml(c.shop_type)}</div>
                </div>
                <span class="badge badge-violet">${escapeHtml(formatDate(c.created_at))}</span>
              </div>
            `).join("")}
          </div>
        </div>
      </section>
    `;

    container.querySelectorAll("[data-dash-nav]").forEach((el) => {
      el.addEventListener("click", () => ctx.navigate(el.dataset.dashNav));
    });

    container.querySelector("#dash-month-select").addEventListener("change", (e) => {
      selectedMonth = Number(e.target.value);
      renderContent();
    });
    container.querySelector("#dash-year-select").addEventListener("change", (e) => {
      selectedYear = Number(e.target.value);
      renderContent();
    });

    renderDashboardCharts({
      monthlySoldSeries,
      monthlyPurSeries,
      instSalesMap,
      activeInventory,
    });
    refreshIcons(container);
  }

  await renderContent();
}

function renderDashboardCharts({ monthlySoldSeries, monthlyPurSeries, instSalesMap, activeInventory }) {
  if (!window.Chart) return;

  const palette = ["#641E2B", "#F28C28", "#F5C542", "#7950F2", "#10B981", "#3B82F6", "#EC4899", "#F59E0B", "#14B8A6", "#8B5CF6", "#D97706"];

  const salesCtx = document.getElementById("chart-monthly-sales");
  if (salesCtx) {
    chartInstances.push(new window.Chart(salesCtx, {
      type: "bar",
      data: {
        labels: MONTH_SHORT,
        datasets: [{
          label: "Units Sold",
          data: monthlySoldSeries,
          backgroundColor: "#F28C28",
          borderRadius: 8,
        }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
    }));
  }

  const purCtx = document.getElementById("chart-monthly-purchases");
  if (purCtx) {
    chartInstances.push(new window.Chart(purCtx, {
      type: "bar",
      data: {
        labels: MONTH_SHORT,
        datasets: [{
          label: "Units Purchased",
          data: monthlyPurSeries,
          backgroundColor: "#641E2B",
          borderRadius: 8,
        }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
    }));
  }

  const cmpCtx = document.getElementById("chart-sales-vs-purchase");
  if (cmpCtx) {
    chartInstances.push(new window.Chart(cmpCtx, {
      type: "line",
      data: {
        labels: MONTH_SHORT,
        datasets: [
          {
            label: "Purchased",
            data: monthlyPurSeries,
            borderColor: "#641E2B",
            backgroundColor: "rgba(100, 30, 43, 0.12)",
            fill: true,
            tension: 0.3,
          },
          {
            label: "Sold",
            data: monthlySoldSeries,
            borderColor: "#10B981",
            backgroundColor: "rgba(16, 185, 129, 0.12)",
            fill: true,
            tension: 0.3,
          },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false },
    }));
  }

  const instCtx = document.getElementById("chart-instrument-sales");
  if (instCtx) {
    const labels = Array.from(instSalesMap.keys());
    const values = Array.from(instSalesMap.values());
    chartInstances.push(new window.Chart(instCtx, {
      type: "bar",
      data: {
        labels: labels.length ? labels : ["No Sales"],
        datasets: [{
          label: "Units Sold",
          data: values.length ? values : [0],
          backgroundColor: palette,
          borderRadius: 6,
        }],
      },
      options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
    }));
  }

  const stockCtx = document.getElementById("chart-stock-dist");
  if (stockCtx) {
    const withStock = activeInventory.filter((i) => i.closing_stock > 0);
    const labels = withStock.length ? withStock.map((i) => i.instrument_name) : ["No Stock"];
    const values = withStock.length ? withStock.map((i) => i.closing_stock) : [1];
    chartInstances.push(new window.Chart(stockCtx, {
      type: "doughnut",
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: withStock.length ? palette : ["#E5E7EB"],
          borderWidth: 2,
          borderColor: "#FFFFFF",
        }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right" } } },
    }));
  }
}
