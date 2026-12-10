import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  RefreshCw,
  Loader2,
  Inbox,
  IndianRupee,
  FileText,
  Wallet,
  CheckCircle2,
  Hourglass,
  Clock,
  XCircle,
  CircleDot,
  AlertTriangle,
} from "lucide-react";

const SERVICE_API_URL = import.meta.env.DEV ? "/service-api" : "https://service.galosolar.com/api";

const inr = (n) => `₹ ${(Number(n) || 0).toLocaleString("en-IN")}`;
const num = (n) => (Number(n) || 0).toLocaleString("en-IN");
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// Visual style per status key; unknown statuses fall back to grey
const STATUS_STYLES = {
  pending: { icon: Hourglass, chip: "bg-brand-100 text-brand-800", bar: "bg-brand-400" },
  approved: { icon: Clock, chip: "bg-blue-100 text-blue-800", bar: "bg-blue-500" },
  paid: { icon: CheckCircle2, chip: "bg-green-100 text-green-800", bar: "bg-green-500" },
  rejected: { icon: XCircle, chip: "bg-red-100 text-red-800", bar: "bg-red-500" },
};
const styleFor = (status = "") =>
  STATUS_STYLES[status.toLowerCase()] || { icon: CircleDot, chip: "bg-ink-100 text-ink-700", bar: "bg-ink-400" };

const MsedclSelectionPayment = () => {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchSummary = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await axios.get(`${SERVICE_API_URL}/admin/msedcl-selection-payment-summary`);
      if (response?.data?.success === false) {
        throw new Error(response.data.message || "Request failed");
      }
      setSummary(response?.data || null);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Failed to load MSEDCL selection payment summary");
      console.error("API Error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const overall = summary?.overall || {};
  const byStatus = useMemo(() => (Array.isArray(summary?.byStatus) ? summary.byStatus : []), [summary]);

  const totalRequests = Number(overall.totalRequests) || 0;
  const totalAmount = Number(overall.totalAmount) || 0;
  const paidAmount = Number(overall.paidAmount) || 0;
  const payableAmount = Number(overall.payableAmount) || 0;
  const awaitingCount = Number(overall.awaitingApprovalCount) || 0;
  const awaitingAmount = Number(overall.awaitingApprovalAmount) || 0;
  const paidPct = pct(paidAmount, totalAmount);

  const kpis = [
    {
      label: "Total Requests",
      value: num(totalRequests),
      sub: `${inr(totalAmount)} total`,
      icon: FileText,
      tone: "bg-ink-100 text-ink-700",
    },
    {
      label: "Paid",
      value: inr(paidAmount),
      sub: `${paidPct}% of total`,
      icon: CheckCircle2,
      tone: "bg-green-50 text-green-600",
    },
    {
      label: "Payable (approved, unpaid)",
      value: inr(payableAmount),
      sub: payableAmount > 0 ? "Ready to pay" : "Nothing due",
      icon: Wallet,
      tone: "bg-blue-50 text-blue-600",
    },
    {
      label: "Awaiting Approval",
      value: num(awaitingCount),
      sub: inr(awaitingAmount),
      icon: Hourglass,
      tone: awaitingCount > 0 ? "bg-brand-100 text-brand-700" : "bg-ink-100 text-ink-500",
    },
  ];

  if (loading && !summary) {
    return (
      <div className="page space-y-5">
        <div className="h-44 animate-pulse rounded-2xl bg-ink-900/90" />
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card h-24 animate-pulse bg-ink-50" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="page space-y-5">
      {/* ===== Hero ===== */}
      <section className="relative overflow-hidden rounded-2xl bg-ink-950 p-5 text-white sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand-400/20 blur-2xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-400/15 px-3 py-1 text-xs font-semibold text-brand-300">
              <IndianRupee className="h-3.5 w-3.5" />
              {summary?.message || "MSEDCL selection payment summary"}
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">MSEDCL Selection Payment</h1>
            <p className="mt-1 text-sm text-ink-300">
              {num(totalRequests)} requests worth {inr(totalAmount)}
            </p>
          </div>
          <button
            onClick={fetchSummary}
            disabled={loading}
            className="btn self-start bg-brand-400 text-ink-950 hover:bg-brand-300"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {/* Paid progress */}
        <div className="relative mt-6">
          <div className="flex items-end justify-between text-sm">
            <span className="text-ink-300">Payment progress</span>
            <span className="font-semibold">
              <span className="text-brand-400">{inr(paidAmount)}</span>
              <span className="text-ink-400"> / {inr(totalAmount)}</span>
            </span>
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-400 to-green-400 transition-all duration-700"
              style={{ width: `${paidPct}%` }}
            />
          </div>
          <div className="mt-1.5 text-xs text-ink-400">{paidPct}% paid</div>
        </div>
      </section>

      {error && (
        <div className="card flex items-center gap-2 border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* ===== KPIs ===== */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="card flex items-center justify-between gap-3 px-4 py-4">
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink-500">{k.label}</div>
                <div className="mt-0.5 truncate text-2xl font-bold tabular-nums text-ink-950">{k.value}</div>
                <div className="mt-0.5 text-xs text-ink-500">{k.sub}</div>
              </div>
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${k.tone}`}>
                <Icon className="h-5 w-5" />
              </span>
            </div>
          );
        })}
      </div>

      {/* ===== By status ===== */}
      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-950">Status breakdown</h2>
          <span className="text-xs text-ink-500">{byStatus.length} stages</span>
        </div>

        {byStatus.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-ink-500">
            <Inbox className="h-8 w-8" />
            No status data
          </div>
        ) : (
          <>
            {/* Stacked distribution bar (by count) */}
            <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-ink-100">
              {byStatus.map((s) =>
                s.count > 0 ? (
                  <div
                    key={s.status}
                    className={styleFor(s.status).bar}
                    style={{ width: `${pct(s.count, totalRequests)}%` }}
                    title={`${s.label}: ${num(s.count)}`}
                  />
                ) : null,
              )}
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {byStatus.map((s) => {
                const st = styleFor(s.status);
                const Icon = st.icon;
                const share = pct(s.count, totalRequests);
                return (
                  <div
                    key={s.status}
                    className={`rounded-xl border p-4 transition-colors ${
                      s.count > 0 ? "border-ink-200 bg-white" : "border-dashed border-ink-200 bg-ink-50/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${st.chip}`}>
                        <Icon className="h-3.5 w-3.5" />
                        {s.label || s.status}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-ink-500">{share}%</span>
                    </div>
                    <div className="mt-3 text-2xl font-bold tabular-nums text-ink-950">{num(s.count)}</div>
                    <div className="text-sm text-ink-600">{inr(s.amount)}</div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-100">
                      <div className={`h-full rounded-full ${st.bar}`} style={{ width: `${share}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {loading && summary && (
        <div className="flex items-center justify-center gap-2 text-sm text-ink-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Refreshing…
        </div>
      )}
    </div>
  );
};

export default MsedclSelectionPayment;
