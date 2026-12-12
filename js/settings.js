import { friendlyErrorMessage } from "./supabase.js";
import {
  escapeHtml,
  todayISO,
  exportToExcel,
  showToast,
  showConfirm,
  setButtonLoading,
  refreshIcons,
} from "./utilities.js";

export async function renderSettings(container, ctx) {
  await ctx.loadBusinessSettings();
  const biz = ctx.businessSettings || {};
  const shopTypes = await ctx.loadShopTypes();

  container.innerHTML = `
    <div class="page-header-bar">
      <div>
        <h2>Settings &amp; Administration</h2>
        <p class="page-subtitle">Business profile, low-stock threshold, shop types, and backup/restore</p>
      </div>
    </div>

    <div class="form-grid" style="align-items:start;">
      <!-- Business Details -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title"><i data-lucide="store"></i> Business Information</h3>
        </div>
        <form id="biz-settings-form" class="form-stack">
          <div class="form-group">
            <label for="set-biz-name">Business Name <span class="required-star">*</span></label>
            <input id="set-biz-name" type="text" class="form-control" value="${escapeHtml(biz.business_name || "")}" required />
          </div>
          <div class="form-group">
            <label for="set-biz-phone">Contact Number</label>
            <input id="set-biz-phone" type="text" class="form-control" value="${escapeHtml(biz.contact_number || "")}" placeholder="e.g., 9876543210" />
          </div>
          <div class="form-group">
            <label for="set-biz-addr">Business Address</label>
            <textarea id="set-biz-addr" class="form-control" placeholder="Shop address shown on receipts &amp; PDFs">${escapeHtml(biz.address || "")}</textarea>
          </div>
          <div class="form-group">
            <label for="set-biz-logo">Business Logo URL (optional)</label>
            <input id="set-biz-logo" type="text" class="form-control" value="${escapeHtml(biz.logo_url || "")}" placeholder="Leave blank to use default logo" />
          </div>
          <div class="form-group">
            <label for="set-low-threshold">Low Stock Threshold</label>
            <input id="set-low-threshold" type="number" min="0" step="1" class="form-control" value="${Number(biz.low_stock_threshold ?? 5)}" required />
            <small style="color:var(--muted);">Alert when stock is at or below this quantity.</small>
          </div>
          <button type="submit" id="save-biz-btn" class="btn btn-primary">Save Business Settings</button>
        </form>
      </div>

      <!-- Manage Shop Types & Shortcuts -->
      <div class="form-stack">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="tags"></i> Manage Shop Types</h3>
          </div>
          <form id="add-shop-type-settings-form" style="display:flex; gap:8px; margin-bottom:14px;">
            <input id="new-st-input" type="text" class="form-control" placeholder="New shop type..." required />
            <button type="submit" class="btn btn-primary">Add</button>
          </form>
          <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:18px;">
            ${shopTypes.map((st) => `
              <span class="badge badge-info" style="padding:7px 12px; font-size:0.84rem;">
                ${escapeHtml(st.name)}
                ${!st.is_default ? `<button type="button" data-del-st="${st.id}" style="border:none;background:transparent;cursor:pointer;font-weight:700;margin-left:4px;">&times;</button>` : ""}
              </span>
            `).join("")}
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:10px; border-top:1px solid var(--border); padding-top:14px;">
            <button type="button" class="btn btn-cream btn-sm" data-set-nav="instruments"><i data-lucide="scale"></i> Manage Instruments</button>
            <button type="button" class="btn btn-cream btn-sm" data-set-nav="dealers"><i data-lucide="truck"></i> Manage Dealers</button>
            <button type="button" class="btn btn-cream btn-sm" data-set-nav="customers"><i data-lucide="users"></i> Manage Customers</button>
          </div>
        </div>

        <!-- Data Export, Backup & Restore -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><i data-lucide="database-backup"></i> Data Export, Backup &amp; Restore</h3>
          </div>
          <div class="form-stack">
            <button type="button" class="btn btn-emerald" id="btn-export-all-excel">
              <i data-lucide="file-spreadsheet"></i> Export Business Records to Excel
            </button>
            <button type="button" class="btn btn-violet" id="btn-download-json-backup">
              <i data-lucide="download"></i> Download Full JSON Backup
            </button>
            <div style="border-top:1px solid var(--border); padding-top:14px;">
              <label for="restore-file-input" style="font-weight:600; display:block; margin-bottom:8px;">Restore Master Data from JSON Backup</label>
              <input id="restore-file-input" type="file" accept=".json" class="form-control" />
              <small style="color:var(--muted); display:block; margin-top:6px;">Validates backup file and asks confirmation before updating records.</small>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-set-nav]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.navigate(btn.dataset.setNav));
  });

  container.querySelector("#biz-settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = container.querySelector("#save-biz-btn");
    const restore = setButtonLoading(btn, "Saving...");
    try {
      const payload = {
        business_name: container.querySelector("#set-biz-name").value.trim(),
        contact_number: container.querySelector("#set-biz-phone").value.trim(),
        address: container.querySelector("#set-biz-addr").value.trim(),
        logo_url: container.querySelector("#set-biz-logo").value.trim(),
        low_stock_threshold: Number(container.querySelector("#set-low-threshold").value),
      };
      const { error } = await ctx.sb.from("business_settings").update(payload).eq("id", 1);
      if (error) throw error;
      await ctx.loadBusinessSettings();
      showToast("Business settings updated!", "success");
    } catch (err) {
      showToast(friendlyErrorMessage(err, "Could not update settings."), "error");
    } finally {
      restore();
    }
  });

  container.querySelector("#add-shop-type-settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = container.querySelector("#new-st-input").value.trim();
    if (!val) return;
    try {
      const { error } = await ctx.sb.from("shop_types").insert({ name: val, is_default: false });
      if (error) throw error;
      showToast(`Shop type "${val}" added!`, "success");
      renderSettings(container, ctx);
    } catch (err) {
      showToast(friendlyErrorMessage(err, "Could not add shop type."), "error");
    }
  });

  container.querySelectorAll("[data-del-st]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const { error } = await ctx.sb.from("shop_types").delete().eq("id", btn.dataset.delSt);
        if (error) throw error;
        showToast("Shop type removed.", "success");
        renderSettings(container, ctx);
      } catch (err) {
        showToast(friendlyErrorMessage(err, "Could not remove shop type."), "error");
      }
    });
  });

  async function fetchFullBackupPayload() {
    const [insts, custs, dlrs, sts, os, pur, sal] = await Promise.all([
      ctx.sb.from("instruments").select("*"),
      ctx.sb.from("customers").select("*"),
      ctx.sb.from("dealers").select("*"),
      ctx.sb.from("shop_types").select("*"),
      ctx.sb.from("opening_stock").select("*"),
      ctx.sb.from("purchases").select("*, purchase_items(*)"),
      ctx.sb.from("sales").select("*, sale_items(*)"),
    ]);
    return {
      exported_at: new Date().toISOString(),
      business_settings: ctx.businessSettings,
      shop_types: sts.data || [],
      instruments: insts.data || [],
      customers: custs.data || [],
      dealers: dlrs.data || [],
      opening_stock: os.data || [],
      purchases: pur.data || [],
      sales: sal.data || [],
    };
  }

  container.querySelector("#btn-export-all-excel").addEventListener("click", async () => {
    const data = await fetchFullBackupPayload();
    exportToExcel(
      [
        { sheetName: "Instruments", rows: data.instruments },
        { sheetName: "Customers", rows: data.customers },
        { sheetName: "Dealers", rows: data.dealers },
        { sheetName: "Opening Stock", rows: data.opening_stock },
      ],
      `Business_Backup_${todayISO()}.xlsx`
    );
  });

  container.querySelector("#btn-download-json-backup").addEventListener("click", async () => {
    const data = await fetchFullBackupPayload();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `weighing-scale-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup JSON downloaded!", "success");
  });

  container.querySelector("#restore-file-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.instruments) || !Array.isArray(parsed.customers)) {
        showToast("Invalid backup file format.", "error");
        return;
      }

      const ok = await showConfirm({
        title: "Confirm Backup Restore",
        message: `Backup contains ${parsed.instruments.length} instruments, ${parsed.customers.length} customers, and ${(parsed.dealers || []).length} dealers. Existing matching records will be updated. Continue?`,
        confirmText: "Yes, Restore Data",
        danger: true,
      });
      if (!ok) return;

      if (parsed.business_settings) {
        const { business_name, logo_url, address, contact_number, low_stock_threshold } = parsed.business_settings;
        await ctx.sb.from("business_settings").update({ business_name, logo_url, address, contact_number, low_stock_threshold }).eq("id", 1);
      }
      for (const st of parsed.shop_types || []) {
        await ctx.sb.from("shop_types").upsert({ name: st.name, is_default: Boolean(st.is_default) }, { onConflict: "name" });
      }
      for (const inst of parsed.instruments) {
        await ctx.sb.from("instruments").upsert(
          { name: inst.name, brand: inst.brand || "", capacity: inst.capacity || "", notes: inst.notes || "", is_active: inst.is_active !== false },
          { onConflict: "name" }
        );
      }
      for (const cust of parsed.customers) {
        await ctx.sb.from("customers").upsert(
          { name: cust.name, mobile: cust.mobile, shop_type: cust.shop_type || "General Store", address: cust.address || "", notes: cust.notes || "" },
          { onConflict: "mobile" }
        );
      }
      for (const dlr of parsed.dealers || []) {
        const { data: existingDlr } = await ctx.sb.from("dealers").select("id").eq("name", dlr.name).maybeSingle();
        if (!existingDlr) {
          await ctx.sb.from("dealers").insert({ name: dlr.name, mobile: dlr.mobile || "", business_name: dlr.business_name || "", address: dlr.address || "", notes: dlr.notes || "" });
        }
      }

      await ctx.loadBusinessSettings();
      showToast("Backup master data restored successfully!", "success");
      renderSettings(container, ctx);
    } catch (err) {
      showToast(friendlyErrorMessage(err, "Could not restore backup file."), "error");
    } finally {
      e.target.value = "";
    }
  });

  refreshIcons(container);
}
