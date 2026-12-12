import { APP_CONFIG } from "./config.js";

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

export const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

/**
 * Escapes HTML to prevent XSS when rendering user-entered text.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Returns today's date as YYYY-MM-DD in local time.
 */
export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Extracts { year, month } (month 1-12) from a YYYY-MM-DD date string.
 */
export function getYearMonthFromDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  const parts = dateStr.split("-").map(Number);
  if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return { year: parts[0], month: parts[1] };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

/**
 * Formats YYYY-MM-DD into readable DD Mon YYYY (e.g. 10 Dec 2026).
 */
export function formatDate(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
  const day = String(d.getDate()).padStart(2, "0");
  const mon = MONTH_SHORT[d.getMonth()];
  const yr = d.getFullYear();
  return `${day} ${mon} ${yr}`;
}

/**
 * Formats friendly current full date for header.
 */
export function formatLongDate(dateObj = new Date()) {
  return dateObj.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Formats month + year (e.g., December 2026).
 */
export function formatMonthYear(year, month) {
  return `${MONTH_NAMES[month - 1] || ""} ${year}`;
}

/**
 * Formats currency cleanly (or "-" when null/empty).
 */
export function formatCurrency(amount) {
  if (amount === null || amount === undefined || amount === "") return "-";
  const num = Number(amount);
  if (Number.isNaN(num)) return "-";
  return `${APP_CONFIG.currencySymbol}${num.toLocaleString("en-IN", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Generates a unique idempotency token for safe double-click protection.
 */
export function generateIdempotencyKey() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `key-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Validates a mobile number (7 to 15 digits, allowing spaces/+/-).
 */
export function normalizeMobile(mobile) {
  return String(mobile || "").replace(/\s+/g, "").trim();
}

export function isValidMobile(mobile) {
  const digits = String(mobile || "").replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

/**
 * Displays a clear toast notification.
 */
export function showToast(message, type = "success", duration = 4000) {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  const iconName =
    type === "success" ? "check-circle-2" :
    type === "error" ? "alert-circle" :
    type === "warning" ? "alert-triangle" : "info";

  toast.innerHTML = `
    <span class="toast-icon"><i data-lucide="${iconName}"></i></span>
    <span class="toast-msg">${escapeHtml(message)}</span>
    <button type="button" class="toast-close" aria-label="Close">&times;</button>
  `;

  toast.querySelector(".toast-close").addEventListener("click", () => toast.remove());
  container.appendChild(toast);
  refreshIcons(toast);

  setTimeout(() => {
    toast.classList.add("toast-leaving");
    setTimeout(() => toast.remove(), 250);
  }, duration);
}

/**
 * Shows a friendly confirmation modal and resolves true/false.
 */
export function showConfirm({
  title = "Please Confirm",
  message = "Are you sure you want to continue?",
  confirmText = "Yes, Continue",
  cancelText = "Cancel",
  danger = false,
  requireReason = false,
  reasonLabel = "Reason (optional)",
} = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="modal-card modal-sm" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="icon-btn modal-close" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">
          <p class="confirm-text">${escapeHtml(message)}</p>
          ${requireReason ? `
            <div class="form-group" style="margin-top: 12px;">
              <label for="confirm-reason-input">${escapeHtml(reasonLabel)}</label>
              <input id="confirm-reason-input" type="text" class="form-control" placeholder="Enter reason..." />
            </div>
          ` : ""}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline modal-cancel">${escapeHtml(cancelText)}</button>
          <button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"} modal-confirm">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    `;

    const cleanup = (result) => {
      backdrop.remove();
      resolve(result);
    };

    backdrop.querySelector(".modal-close").addEventListener("click", () => cleanup(requireReason ? { confirmed: false, reason: "" } : false));
    backdrop.querySelector(".modal-cancel").addEventListener("click", () => cleanup(requireReason ? { confirmed: false, reason: "" } : false));
    backdrop.querySelector(".modal-confirm").addEventListener("click", () => {
      const reason = requireReason ? backdrop.querySelector("#confirm-reason-input").value.trim() : "";
      cleanup(requireReason ? { confirmed: true, reason } : true);
    });
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) cleanup(requireReason ? { confirmed: false, reason: "" } : false);
    });

    document.body.appendChild(backdrop);
  });
}

/**
 * Opens a custom modal with provided HTML body and returns { close, element }.
 */
export function openModal({ title, bodyHtml, size = "md", onMount = null }) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal-card modal-${size}" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="icon-btn modal-close" aria-label="Close">&times;</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
    </div>
  `;

  const close = () => backdrop.remove();
  backdrop.querySelector(".modal-close").addEventListener("click", close);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });

  document.body.appendChild(backdrop);
  refreshIcons(backdrop);
  if (typeof onMount === "function") {
    onMount(backdrop, close);
  }
  return { close, element: backdrop };
}

/**
 * Re-renders Lucide icons safely.
 */
export function refreshIcons(root = document) {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons({ root });
  }
}

/**
 * Exports rows (array of flat objects) to an Excel file using SheetJS.
 */
export function exportToExcel(sheets, filename) {
  if (!window.XLSX) {
    showToast("Excel library is still loading. Please try again in a moment.", "error");
    return;
  }
  const wb = window.XLSX.utils.book_new();
  for (const { sheetName, rows } of sheets) {
    const safeRows = rows && rows.length > 0 ? rows : [{ Message: "No records found for the selected period" }];
    const ws = window.XLSX.utils.json_to_sheet(safeRows);
    // Auto-calculate friendly column widths
    const keys = Object.keys(safeRows[0]);
    ws["!cols"] = keys.map((k) => {
      const maxLen = Math.max(
        k.length,
        ...safeRows.map((r) => String(r[k] ?? "").length)
      );
      return { wch: Math.min(Math.max(maxLen + 4, 12), 42) };
    });
    window.XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  }
  window.XLSX.writeFile(wb, filename);
  showToast(`Excel downloaded: ${filename}`, "success");
}

/**
 * Generates a professional PDF report with Business Header, Period, Table, and Page Numbers.
 */
export function exportToPDF({
  business = {},
  title = "Report",
  periodLabel = "",
  columns = [],
  rows = [],
  summaryText = "",
  filename = "report.pdf",
  orientation = "portrait",
}) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast("PDF library is still loading. Please try again in a moment.", "error");
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation, unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band in Deep Maroon
  doc.setFillColor(100, 30, 43);
  doc.rect(0, 0, pageWidth, 82, "F");

  doc.setTextColor(255, 252, 245);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(business.business_name || "Weighing Scale Business", 36, 30);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const contactLine = [business.address, business.contact_number].filter(Boolean).join("  |  ");
  if (contactLine) {
    doc.text(contactLine, 36, 48);
  }
  doc.text(`Generated: ${formatLongDate(new Date())}`, pageWidth - 36, 30, { align: "right" });
  if (periodLabel) {
    doc.setFont("helvetica", "bold");
    doc.text(`Period: ${periodLabel}`, pageWidth - 36, 48, { align: "right" });
  }

  // Title block
  doc.setTextColor(73, 51, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(title, 36, 108);

  if (summaryText) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(102, 85, 75);
    doc.text(summaryText, 36, 126);
  }

  doc.autoTable({
    startY: summaryText ? 140 : 124,
    head: [columns],
    body: rows.length > 0 ? rows : [["No records found"]],
    theme: "grid",
    headStyles: {
      fillColor: [100, 30, 43],
      textColor: [255, 252, 245],
      fontStyle: "bold",
      fontSize: 9,
    },
    bodyStyles: {
      textColor: [73, 51, 38],
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [255, 248, 236],
    },
    styles: {
      cellPadding: 6,
      overflow: "linebreak",
    },
    margin: { left: 36, right: 36, bottom: 44 },
    didDrawPage: (data) => {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFontSize(8.5);
      doc.setTextColor(120, 105, 95);
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth / 2,
        doc.internal.pageSize.getHeight() - 20,
        { align: "center" }
      );
    },
  });

  doc.save(filename);
  showToast(`PDF downloaded: ${filename}`, "success");
}

/**
 * Generates a clean month/year selector HTML snippet.
 */
export function buildMonthYearOptions(selectedYear, selectedMonth) {
  const monthOpts = MONTH_NAMES.map(
    (name, idx) => `<option value="${idx + 1}" ${idx + 1 === selectedMonth ? "selected" : ""}>${name}</option>`
  ).join("");
  const currentYear = new Date().getFullYear();
  const minYear = Math.min(2024, selectedYear);
  const maxYear = Math.max(currentYear + 2, selectedYear);
  let yearOpts = "";
  for (let y = minYear; y <= maxYear; y++) {
    yearOpts += `<option value="${y}" ${y === selectedYear ? "selected" : ""}>${y}</option>`;
  }
  return { monthOpts, yearOpts };
}

/**
 * Returns YYYY-MM-DD bounds for a year and month (1-12).
 */
export function getMonthDateBounds(year, month) {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const end = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

/**
 * Sets a button into loading state and returns a restore function.
 */
export function setButtonLoading(btn, loadingText = "Saving...") {
  if (!btn) return () => {};
  const originalHtml = btn.innerHTML;
  const originalDisabled = btn.disabled;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-inline"></span> ${escapeHtml(loadingText)}`;
  return () => {
    btn.disabled = originalDisabled;
    btn.innerHTML = originalHtml;
    refreshIcons(btn);
  };
}
