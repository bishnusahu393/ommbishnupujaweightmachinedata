import { requireAuth } from "./auth.js";
import { getSupabase } from "./supabase.js";
import { escapeHtml, formatLongDate, refreshIcons, openModal, showToast } from "./utilities.js";
import { renderDashboard } from "./dashboard.js";
import { renderInstruments } from "./instruments.js";
import { renderPurchases } from "./purchases.js";
import { renderSales } from "./sales.js";
import { renderInventory } from "./inventory.js";
import { renderCustomers } from "./customers.js";
import { renderDealers } from "./dealers.js";
import { renderReports } from "./reports.js";
import { renderTransactions } from "./transactions.js";
import { renderSettings } from "./settings.js";

const PAGE_TITLES = {
  dashboard: "Dashboard",
  "new-sale": "New Sale",
  purchases: "Purchase Stock",
  inventory: "Inventory Management",
  customers: "Customers",
  dealers: "Dealers",
  reports: "Monthly Reports",
  transactions: "Transaction History",
  instruments: "Instrument Management",
  settings: "Settings",
};

const PAGE_RENDERERS = {
  dashboard: renderDashboard,
  "new-sale": renderSales,
  purchases: renderPurchases,
  inventory: renderInventory,
  customers: renderCustomers,
  dealers: renderDealers,
  reports: renderReports,
  transactions: renderTransactions,
  instruments: renderInstruments,
  settings: renderSettings,
};

const SIDEBAR_COLLAPSED_KEY = "wsm_sidebar_collapsed";

async function bootstrapApp() {
  const authInfo = await requireAuth();
  if (!authInfo.configured) {
    document.getElementById("app-loader").classList.add("hidden");
    document.getElementById("app-shell").classList.remove("hidden");
    document.getElementById("main-content").innerHTML = `
      <div class="alert-box alert-warning">
        <i data-lucide="alert-triangle"></i>
        <div>
          <strong>Supabase Not Configured</strong>
          <p style="margin:4px 0 0;">Please set <code>SUPABASE_URL</code> and <code>SUPABASE_PUBLISHABLE_KEY</code> in <code>js/config.js</code>.</p>
        </div>
      </div>
    `;
    refreshIcons();
    return;
  }

  const sb = getSupabase();
  const appLoader = document.getElementById("app-loader");
  const appShell = document.getElementById("app-shell");
  const mainContent = document.getElementById("main-content");
  const topbarTitle = document.getElementById("topbar-page-title");
  const topbarDate = document.getElementById("topbar-date");

  topbarDate.textContent = formatLongDate(new Date());

  // Restore sidebar preference from localStorage (UI preference only)
  if (localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1") {
    appShell.classList.add("sidebar-collapsed");
  }

  const ctx = {
    sb,
    user: authInfo.user,
    profile: authInfo.profile,
    businessSettings: {
      business_name: "Weighing Scale Business",
      logo_url: "",
      address: "",
      contact_number: "",
      low_stock_threshold: 5,
    },
    currentPage: "dashboard",
    async loadBusinessSettings() {
      const { data } = await sb
        .from("business_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (data) {
        ctx.businessSettings = data;
      }
      ctx.refreshShellBranding();
      return ctx.businessSettings;
    },
    refreshShellBranding() {
      const bizName = ctx.businessSettings.business_name || "Weighing Scale";
      document.getElementById("sidebar-business-name").textContent = bizName;
      const logoEl = document.getElementById("sidebar-logo");
      logoEl.src = ctx.businessSettings.logo_url || "./assets/logo.png";
      logoEl.onerror = () => { logoEl.src = "./assets/logo.png"; };

      const fullName = ctx.profile?.full_name || ctx.user?.email || "Owner";
      document.getElementById("user-display-name").textContent = fullName;
      document.getElementById("user-display-role").textContent = ctx.profile?.role || "owner";
      const initials = fullName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join("") || "WS";
      document.getElementById("user-avatar-initials").textContent = initials;
    },
    async loadMonthlyInventory(year, month) {
      const { data, error } = await sb.rpc("get_monthly_inventory", {
        p_year: Number(year),
        p_month: Number(month),
      });
      if (error) throw error;
      return data || [];
    },
    async loadInstruments({ activeOnly = false } = {}) {
      let query = sb.from("instruments").select("*").order("name", { ascending: true });
      if (activeOnly) query = query.eq("is_active", true);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    async loadShopTypes() {
      const { data, error } = await sb.from("shop_types").select("*").order("name", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async loadDealers() {
      const { data, error } = await sb.from("dealers").select("*").order("name", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async loadCustomers() {
      const { data, error } = await sb.from("customers").select("*").eq("is_archived", false).order("name", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    async navigate(page, params = {}) {
      if (!PAGE_RENDERERS[page]) page = "dashboard";
      ctx.currentPage = page;
      window.location.hash = page;

      topbarTitle.textContent = PAGE_TITLES[page] || "Dashboard";
      document.querySelectorAll(".sidebar-nav .nav-item").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.page === page);
      });
      document.querySelectorAll(".mobile-bottom-nav .mobile-nav-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.page === page);
      });

      appShell.classList.remove("mobile-sidebar-open");

      mainContent.innerHTML = `
        <div class="card" style="text-align:center; padding: 48px 20px;">
          <div class="spinner-ring"></div>
          <p style="margin:0; color: var(--muted);">Loading ${escapeHtml(PAGE_TITLES[page])}...</p>
        </div>
      `;

      try {
        await PAGE_RENDERERS[page](mainContent, ctx, params);
        refreshIcons(mainContent);
      } catch (err) {
        console.error(err);
        showToast(err.message || "Could not load this section.", "error");
        mainContent.innerHTML = `
          <div class="alert-box alert-danger">
            <i data-lucide="alert-circle"></i>
            <div>
              <strong>Could not load ${escapeHtml(PAGE_TITLES[page])}</strong>
              <p style="margin:4px 0 0;">${escapeHtml(err.message || "Please check your Supabase connection and try again.")}</p>
            </div>
          </div>
        `;
        refreshIcons(mainContent);
      }
    },
  };

  await ctx.loadBusinessSettings();

  // Navigation event handlers
  document.querySelectorAll(".sidebar-nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => ctx.navigate(btn.dataset.page));
  });

  document.querySelectorAll(".mobile-bottom-nav .mobile-nav-btn[data-page]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.navigate(btn.dataset.page));
  });

  document.querySelectorAll(".quick-top-btn[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.navigate(btn.dataset.nav));
  });

  document.getElementById("user-profile-chip").addEventListener("click", () => {
    ctx.navigate("settings");
  });

  document.getElementById("sidebar-collapse-btn").addEventListener("click", () => {
    appShell.classList.toggle("sidebar-collapsed");
    localStorage.setItem(
      SIDEBAR_COLLAPSED_KEY,
      appShell.classList.contains("sidebar-collapsed") ? "1" : "0"
    );
  });

  // Mobile sidebar toggles
  const openMobileMenu = () => appShell.classList.add("mobile-sidebar-open");
  const closeMobileMenu = () => appShell.classList.remove("mobile-sidebar-open");
  document.getElementById("mobile-menu-btn").addEventListener("click", openMobileMenu);
  document.getElementById("sidebar-close-btn").addEventListener("click", closeMobileMenu);
  document.getElementById("sidebar-backdrop").addEventListener("click", closeMobileMenu);

  // Mobile "More" button opens a friendly big-tile menu
  document.getElementById("mobile-more-btn").addEventListener("click", () => {
    openModal({
      title: "All Business Sections",
      size: "sm",
      bodyHtml: `
        <div class="form-grid">
          <button type="button" class="btn btn-cream" data-more-nav="customers"><i data-lucide="users"></i> Customers</button>
          <button type="button" class="btn btn-cream" data-more-nav="dealers"><i data-lucide="truck"></i> Dealers</button>
          <button type="button" class="btn btn-cream" data-more-nav="reports"><i data-lucide="bar-chart-3"></i> Monthly Reports</button>
          <button type="button" class="btn btn-cream" data-more-nav="transactions"><i data-lucide="history"></i> Transactions</button>
          <button type="button" class="btn btn-cream" data-more-nav="instruments"><i data-lucide="scale"></i> Instruments</button>
          <button type="button" class="btn btn-cream" data-more-nav="settings"><i data-lucide="settings"></i> Settings</button>
        </div>
      `,
      onMount(el, close) {
        el.querySelectorAll("[data-more-nav]").forEach((b) => {
          b.addEventListener("click", () => {
            close();
            ctx.navigate(b.dataset.moreNav);
          });
        });
      },
    });
  });

  // Global top search bar (searches instruments, customers, dealers)
  const topbarEl = document.querySelector(".topbar");
  const searchInput = document.getElementById("global-search-input");
  const searchDropdown = document.getElementById("global-search-results");
  const mobileSearchBtn = document.getElementById("mobile-search-toggle-btn");
  let searchTimer = null;

  mobileSearchBtn?.addEventListener("click", () => {
    topbarEl.classList.toggle("mobile-search-open");
    if (topbarEl.classList.contains("mobile-search-open")) {
      setTimeout(() => searchInput.focus(), 50);
    } else {
      searchDropdown.classList.add("hidden");
    }
  });

  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = searchInput.value.trim();
    if (q.length < 2) {
      searchDropdown.classList.add("hidden");
      return;
    }
    searchTimer = setTimeout(async () => {
      try {
        const [{ data: insts }, { data: custs }, { data: dlrs }] = await Promise.all([
          sb.from("instruments").select("id, name").ilike("name", `%${q}%`).limit(4),
          sb.from("customers").select("id, name, mobile").eq("is_archived", false).or(`name.ilike.%${q}%,mobile.ilike.%${q}%`).limit(4),
          sb.from("dealers").select("id, name").ilike("name", `%${q}%`).limit(4),
        ]);

        const items = [];
        (insts || []).forEach((i) => items.push({ label: i.name, type: "Instrument", page: "instruments", params: { search: i.name } }));
        (custs || []).forEach((c) => items.push({ label: `${c.name} (${c.mobile})`, type: "Customer", page: "customers", params: { customerId: c.id } }));
        (dlrs || []).forEach((d) => items.push({ label: d.name, type: "Dealer", page: "dealers", params: { dealerId: d.id } }));

        if (items.length === 0) {
          searchDropdown.innerHTML = `<div style="padding:10px; color:var(--muted); font-size:0.86rem;">No matching records found.</div>`;
        } else {
          searchDropdown.innerHTML = items.map((it, idx) => `
            <button type="button" class="search-result-item" data-idx="${idx}">
              <span>${escapeHtml(it.label)}</span>
              <span class="badge badge-info">${escapeHtml(it.type)}</span>
            </button>
          `).join("");
          searchDropdown.querySelectorAll(".search-result-item").forEach((btn) => {
            btn.addEventListener("click", () => {
              const target = items[Number(btn.dataset.idx)];
              searchDropdown.classList.add("hidden");
              searchInput.value = "";
              ctx.navigate(target.page, target.params);
            });
          });
        }
        searchDropdown.classList.remove("hidden");
      } catch {
        searchDropdown.classList.add("hidden");
      }
    }, 220);
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".topbar-search") && !e.target.closest("#mobile-search-toggle-btn")) {
      searchDropdown.classList.add("hidden");
    }
  });

  // Reveal shell and load initial page
  appLoader.classList.add("hidden");
  appShell.classList.remove("hidden");
  refreshIcons(appShell);

  const hashPage = window.location.hash.replace("#", "").trim();
  const initialPage = PAGE_RENDERERS[hashPage] ? hashPage : "dashboard";
  await ctx.navigate(initialPage);
}

bootstrapApp();
