// Role permissions from the API guide (same for contractors and equipment)
export const VIEW_ROLES = ["Admin", "Purchase", "Store", "Production"];
export const MANAGE_ROLES = ["Admin", "Purchase"];
export const DELETE_ROLES = ["Admin"];
export const PAGE_SIZES = [10, 20, 50, 100];

export const CONTACT_RE = /^\d{10}$/;

// 403 "Token expired" should route to login, not show as a form error
export const isTokenExpired = (err) => err?.status === 403 && err?.message === "Token expired";

export const formatDateTime = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

// Issue request statuses — note the API spells the rejected state "Reject"
export const ISSUE_STATUSES = ["Pending", "Approved", "Reject"];
export const ISSUE_STATUS_LABEL = { Pending: "Pending", Approved: "Approved", Reject: "Rejected" };
export const ISSUE_STATUS_BADGE = { Pending: "badge-yellow", Approved: "badge-green", Reject: "badge-red" };
export const ISSUE_CREATE_ROLES = ["Store"];
export const ISSUE_VIEW_ROLES = ["Store", "Purchase", "Admin"];
export const ISSUE_DECIDE_ROLES = ["Purchase", "Admin"];

// Stored upload path -> full URL (VITE_API_URL + /uploads + path); absolute URLs pass through
export const toFileUrl = (path) => {
  if (!path || typeof path !== "string") return null;
  const trimmed = path.trim();
  if (!trimmed) return null;
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed;
  const base = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
  const clean = `/${trimmed.replace(/^\/+/, "")}`;
  return `${base}${clean.startsWith("/uploads/") ? clean : `/uploads${clean}`}`;
};

export const formatQty = (n) =>
  Number(n).toLocaleString("en-IN", { maximumFractionDigits: 3 });
