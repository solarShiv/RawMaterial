import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, BellRing, AlertTriangle, FileText, CheckCheck, RefreshCw, ChevronRight } from "lucide-react";
import Api from "../../auth/Api";
import { OVERDUE_DAYS, PO_APPROVALS_EVENT } from "./poNotifications";

const POLL_MS = 5 * 60 * 1000;
const SEEN_KEY = "poNotificationsSeen";

const daysSince = (date) =>
  date ? Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 86400000)) : 0;

const compactINR = (n) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
};

const readSeen = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"));
  } catch {
    return new Set();
  }
};

const NotificationBell = () => {
  const navigate = useNavigate();
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(readSeen);
  const ref = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await Api.get("/admin/getPOsForApproval");
      setPos(res?.data?.data || []);
    } catch (err) {
      console.error("Notification fetch failed:", err?.response?.data?.message || err?.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + polling + sync from the approval page
  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    const onUpdate = (e) => Array.isArray(e.detail) && setPos(e.detail);
    window.addEventListener(PO_APPROVALS_EVENT, onUpdate);
    return () => {
      clearInterval(timer);
      window.removeEventListener(PO_APPROVALS_EVENT, onUpdate);
    };
  }, [load]);

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onClick = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const overdue = useMemo(
    () =>
      pos
        .map((po) => ({ ...po, age: daysSince(po.poDate) }))
        .filter((po) => po.age >= OVERDUE_DAYS)
        .sort((a, b) => b.age - a.age),
    [pos],
  );

  const unread = overdue.filter((po) => !seen.has(po.poId)).length;
  const overdueTotal = overdue.reduce((s, po) => s + (parseFloat(po.grandTotal) || 0), 0);

  const markAllRead = () => {
    // Only keep IDs that are still overdue, so storage doesn't grow forever
    const next = new Set(overdue.map((po) => po.poId));
    setSeen(next);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...next]));
    } catch {
      // ignore storage errors
    }
  };

  const markRead = (poId) => {
    const next = new Set(seen);
    next.add(poId);
    setSeen(next);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...next]));
    } catch {
      // ignore storage errors
    }
  };

  const goTo = (query) => {
    setOpen(false);
    navigate(`/approval-po-invoice${query}`);
  };

  const Icon = unread > 0 ? BellRing : Bell;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
          open ? "bg-ink-100 text-ink-950" : "text-ink-600 hover:bg-ink-100 hover:text-ink-950"
        }`}
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
        title="Notifications"
      >
        <Icon className={`h-5 w-5 ${unread > 0 ? "origin-top animate-bellRing" : ""}`} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-ink-200 bg-white shadow-xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-ink-950">Notifications</div>
              <div className="text-xs text-ink-500">
                {unread > 0 ? `${unread} unread` : "You're all caught up"}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={load}
                className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                title="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
              {unread > 0 && (
                <button
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-950"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
            </div>
          </div>

          {/* Overdue summary */}
          {overdue.length > 0 && (
            <button
              onClick={() => goTo("?filter=overdue")}
              className="flex w-full items-center gap-3 border-b border-red-100 bg-red-50/60 px-4 py-3 text-left hover:bg-red-50"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-red-900">
                  {overdue.length} PO{overdue.length > 1 ? "s" : ""} overdue ({OVERDUE_DAYS}+ days)
                </div>
                <div className="text-xs text-red-800/80">{compactINR(overdueTotal)} awaiting approval</div>
              </div>
              <ChevronRight className="h-4 w-4 text-red-400" />
            </button>
          )}

          {/* List */}
          <ul className="max-h-80 divide-y divide-ink-100 overflow-y-auto">
            {overdue.map((po) => {
              const isUnread = !seen.has(po.poId);
              return (
                <li key={po.poId}>
                  <button
                    onClick={() => {
                      markRead(po.poId);
                      goTo(`?search=${encodeURIComponent(po.poNumber || "")}`);
                    }}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-ink-50 ${
                      isUnread ? "bg-white" : "bg-ink-50/40"
                    }`}
                  >
                    <span className="mt-1.5 flex h-2 w-2 shrink-0">
                      {isUnread && <span className="h-2 w-2 rounded-full bg-red-500" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`truncate font-mono text-[13px] ${isUnread ? "font-semibold text-ink-950" : "text-ink-700"}`}>
                          {po.poNumber}
                        </span>
                        <span className="shrink-0 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 ring-1 ring-inset ring-red-200">
                          {po.age}d overdue
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-xs text-ink-500">
                        {po.vendorName || "—"} · {compactINR(parseFloat(po.grandTotal) || 0)}
                      </div>
                      <div className="truncate text-[11px] text-ink-400">
                        Requested by {po?.createdBy?.name || "—"}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}

            {overdue.length === 0 && (
              <li className="flex flex-col items-center justify-center px-4 py-10 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-green-50 text-green-600">
                  <CheckCheck className="h-5 w-5" />
                </span>
                <div className="mt-2 text-sm font-medium text-ink-800">No overdue purchase orders</div>
                <div className="text-xs text-ink-500">
                  {pos.length > 0 ? `${pos.length} PO(s) pending, all within ${OVERDUE_DAYS} days` : "Nothing pending"}
                </div>
              </li>
            )}
          </ul>

          {/* Footer */}
          <button
            onClick={() => goTo("")}
            className="flex w-full items-center justify-center gap-2 border-t border-ink-100 px-4 py-2.5 text-sm font-medium text-ink-700 hover:bg-ink-50 hover:text-ink-950"
          >
            <FileText className="h-4 w-4" />
            View all {pos.length} pending PO{pos.length === 1 ? "" : "s"}
          </button>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
