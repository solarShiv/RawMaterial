import React, { useCallback, useEffect, useState } from "react";
import {
  Search,
  RefreshCw,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  FileText,
  AlertCircle,
  SlidersHorizontal,
  Warehouse,
  Truck,
  Receipt,
  UserRound,
  CalendarDays,
  Building2,
  Boxes,
  ShieldAlert,
  IndianRupee,
  Inbox,
  ExternalLink,
  ScrollText,
} from "lucide-react";
import Api from "../../../../auth/Api";

const ENDPOINT = "/v2/store-keeper/received-items";

const PO_STATUSES = [
  "Draft",
  "Generated_Downloaded",
  "Approval_Sent",
  "Admin_Approved",
  "Admin_Rejected",
  "PartiallyReceived",
  "Received",
  "Cancelled",
];

const PAGE_SIZES = [20, 50, 100]; // API caps limit at 100
const ALL_TIME_FROM = "2025-01-01"; // the API defaults to today, so "all" needs an early fromDate

// Local calendar date as YYYY-MM-DD (the API's day boundaries are calendar days)
const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayStr = () => ymd(new Date());

const DATE_PRESETS = [
  { key: "today", label: "Today", range: () => ({ fromDate: todayStr(), toDate: "" }) },
  {
    key: "7d",
    label: "Last 7 days",
    range: () => {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      return { fromDate: ymd(d), toDate: "" };
    },
  },
  {
    key: "month",
    label: "This month",
    range: () => {
      const d = new Date();
      return { fromDate: ymd(new Date(d.getFullYear(), d.getMonth(), 1)), toDate: "" };
    },
  },
  { key: "all", label: "All time", range: () => ({ fromDate: ALL_TIME_FROM, toDate: "" }) },
];

const emptyFilters = () => ({
  fromDate: todayStr(),
  toDate: "",
  poNumber: "",
  vendorName: "",
  companyName: "",
  itemName: "",
  invoiceNumber: "",
  vehicleNumber: "",
  itemSource: "",
  poStatus: "",
  damaged: false,
  sortOrder: "desc",
});

const MORE_TEXT_FILTERS = [
  { key: "itemName", label: "Item", placeholder: "Item name" },
  { key: "companyName", label: "Company", placeholder: "Company name" },
  { key: "invoiceNumber", label: "Invoice number", placeholder: "Invoice no." },
  { key: "vehicleNumber", label: "Vehicle number", placeholder: "MP07…" },
];

// Only send filters that have a value; damaged is sent only as "true"
const buildParams = (filters, page, limit) => {
  const params = { page, limit, sortOrder: filters.sortOrder };
  Object.entries(filters).forEach(([key, value]) => {
    if (key === "sortOrder") return;
    if (key === "damaged") {
      if (value) params.damaged = "true";
      return;
    }
    const v = typeof value === "string" ? value.trim() : value;
    if (v) params[key] = v;
  });
  return params;
};

const fileUrl = (path) => {
  if (!path) return null;
  if (/^https?:/i.test(path)) return path;
  const base = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
  return `${base}/${String(path).replace(/^\/+/, "")}`;
};

const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const fmtTime = (iso) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "";
const fmtNum = (n) => (n == null ? "—" : Number(n).toLocaleString("en-IN"));
const fmtMoney = (n, currency = "INR") => {
  if (n == null || isNaN(n)) return "—";
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${currency} ${Number(n).toLocaleString("en-IN")}`;
  }
};
const fmtDisplayDate = (s) => (s ? fmtDate(`${s}T00:00:00`) : "");

const STATUS_STYLE = {
  Received: "bg-green-50 text-green-700 ring-green-600/20",
  PartiallyReceived: "bg-amber-50 text-amber-700 ring-amber-600/20",
  Cancelled: "bg-red-50 text-red-700 ring-red-600/20",
  Admin_Rejected: "bg-red-50 text-red-700 ring-red-600/20",
};
const STATUS_LABEL = { PartiallyReceived: "Partially received" };
const statusLabel = (s) => STATUS_LABEL[s] || s.replace(/_/g, " ");

// ---------- small presentational pieces ----------

const StatTile = ({ icon: Icon, label, value, hint, tone = "ink" }) => {
  const tones = {
    ink: "bg-ink-950 text-brand-400",
    green: "bg-green-100 text-green-700",
    red: "bg-red-100 text-red-600",
    blue: "bg-blue-100 text-blue-700",
  };
  return (
    <div className="card flex items-center gap-4 p-4">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{label}</p>
        <p className="truncate text-xl font-bold tabular-nums text-ink-950">{value}</p>
        {hint && <p className="truncate text-xs text-ink-500">{hint}</p>}
      </div>
    </div>
  );
};

const Meta = ({ icon: Icon, label, primary, secondary, children }) => (
  <div className="min-w-0">
    <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-400">
      <Icon className="h-3.5 w-3.5" /> {label}
    </p>
    <p className="truncate text-sm font-semibold text-ink-950" title={typeof primary === "string" ? primary : undefined}>
      {primary || "—"}
    </p>
    {secondary && (
      <p className="truncate text-xs text-ink-500" title={typeof secondary === "string" ? secondary : undefined}>
        {secondary}
      </p>
    )}
    {children}
  </div>
);

const ReceiptCard = ({ r }) => {
  const [expanded, setExpanded] = useState(false);
  const item = r.item || {};
  const po = r.purchaseOrder || {};
  const bill = fileUrl(r.billFileUrl);
  const challan = fileUrl(r.challanFileUrl);
  const docNumbers = [
    r.invoiceNumber && `Inv ${r.invoiceNumber}`,
    r.challanNumber && `Challan ${r.challanNumber}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const currency = po.currency || "INR";
  const value = item.rate != null && item.receivedQty != null ? item.rate * item.receivedQty : null;
  const ordered = Number(item.orderedQty) || 0;
  const pct = ordered > 0 ? Math.min(100, Math.round(((Number(item.totalReceivedQty) || 0) / ordered) * 100)) : 0;
  const longName = (item.itemName || "").length > 110;
  const damaged = Number(item.damagedQty) > 0;

  return (
    <article className={`card overflow-hidden transition-shadow hover:shadow-md ${damaged ? "border-l-4 border-l-red-500" : ""}`}>
      {/* Item + value */}
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="flex min-w-0 gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-ink-950">
            <Boxes className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3
              className={`text-[15px] font-semibold leading-snug text-ink-950 ${expanded ? "" : "line-clamp-2"}`}
              title={item.itemName}
            >
              {item.itemName || "Unnamed item"}
            </h3>
            {longName && (
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                {expanded ? "Show less" : "Show more"}
              </button>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-md bg-ink-100 px-2 py-0.5 font-medium text-ink-700">
                {item.itemSource === "mongo" ? "System item" : item.itemSource === "mysql" ? "Raw material" : "Item"}
              </span>
              {item.hsnCode && (
                <span className="rounded-md bg-ink-100 px-2 py-0.5 font-medium text-ink-700">HSN {item.hsnCode}</span>
              )}
              {item.modelNumber && (
                <span className="rounded-md bg-ink-100 px-2 py-0.5 font-medium text-ink-700">Model {item.modelNumber}</span>
              )}
              {item.rate != null && (
                <span className="text-ink-500">
                  {fmtMoney(item.rate, currency)} / {item.unit || "unit"}
                  {item.gstRate != null ? ` · GST ${item.gstRate}%` : ""}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-end justify-between gap-6 sm:flex-col sm:items-end sm:gap-1 sm:text-right">
          <div>
            <p className="text-2xl font-bold tabular-nums leading-none text-ink-950">
              {fmtNum(item.receivedQty)} <span className="text-sm font-medium text-ink-500">{item.unit}</span>
            </p>
            <p className="mt-1 text-xs text-ink-500">received in this lot</p>
          </div>
          {value != null && <p className="text-sm font-semibold tabular-nums text-ink-800">{fmtMoney(value, currency)}</p>}
        </div>
      </div>

      {/* Whole PO line for this item: ordered vs received so far */}
      <div className="grid grid-cols-3 divide-x divide-ink-200 border-t border-ink-100">
        <div className="px-4 py-3 sm:px-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Total ordered</p>
          <p className="text-lg font-bold tabular-nums text-ink-950">
            {fmtNum(item.orderedQty)} <span className="text-xs font-medium text-ink-500">{item.unit}</span>
          </p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Total received</p>
          <p className="text-lg font-bold tabular-nums text-green-700">
            {fmtNum(item.totalReceivedQty)} <span className="text-xs font-medium text-ink-500">{item.unit}</span>
          </p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Pending</p>
          <p
            className={`text-lg font-bold tabular-nums ${
              Number(item.pendingQty) > 0 ? "text-amber-700" : "text-ink-400"
            }`}
          >
            {fmtNum(item.pendingQty)} <span className="text-xs font-medium text-ink-500">{item.unit}</span>
          </p>
        </div>
      </div>

      {/* Details */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-ink-100 bg-ink-50/60 px-4 py-4 sm:px-5 lg:grid-cols-4">
        <Meta icon={Building2} label="Vendor" primary={po.vendorName} secondary={po.companyName} />
        <Meta icon={Receipt} label="Purchase order" primary={po.poNumber} secondary={`Dated ${fmtDate(po.poDate)}`}>
          {po.status && (
            <span
              className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                STATUS_STYLE[po.status] || "bg-ink-100 text-ink-700 ring-ink-300"
              }`}
            >
              {statusLabel(po.status)}
            </span>
          )}
        </Meta>
        <Meta icon={Truck} label="Documents / Vehicle" primary={docNumbers} secondary={r.vehicleNumber} />
        <Meta
          icon={CalendarDays}
          label="Received"
          primary={`${fmtDate(r.receivedDate)}, ${fmtTime(r.receivedDate)}`}
          secondary={r.receivedBy?.name ? `by ${r.receivedBy.name}` : ""}
        />
      </div>

      {/* Quantities + PO progress + bill */}
      <div className="flex flex-col gap-3 border-t border-ink-100 px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:gap-6">
        <div className="flex shrink-0 items-center gap-2 text-xs">
          <span className="rounded-md bg-green-50 px-2 py-1 font-semibold text-green-700">Good {fmtNum(item.goodQty)}</span>
          <span
            className={`rounded-md px-2 py-1 font-semibold ${damaged ? "bg-red-50 text-red-700" : "bg-ink-100 text-ink-500"}`}
          >
            Damaged {fmtNum(item.damagedQty)}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 text-xs text-ink-600">
            <span>
              Order progress: <b className="tabular-nums text-ink-900">{pct}%</b> received
            </span>
            <span className={Number(item.pendingQty) > 0 ? "font-semibold text-amber-700" : "font-semibold text-green-700"}>
              {Number(item.pendingQty) > 0 ? "In progress" : "Complete"}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full ${pct >= 100 ? "bg-green-500" : "bg-amber-500"}`} style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {r.remarks?.trim() && (
            <span className="max-w-[220px] truncate text-xs italic text-ink-500" title={r.remarks}>
              "{r.remarks}"
            </span>
          )}
          {bill && (
            <a
              href={bill}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink-900 hover:bg-ink-100"
            >
              <FileText className="h-4 w-4" /> View invoice <ExternalLink className="h-3 w-3 text-ink-400" />
            </a>
          )}
          {challan && (
            <a
              href={challan}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink-900 hover:bg-ink-100"
            >
              <ScrollText className="h-4 w-4" /> View challan <ExternalLink className="h-3 w-3 text-ink-400" />
            </a>
          )}
          {!bill && !challan && <span className="text-xs text-ink-400">No document uploaded</span>}
        </div>
      </div>
    </article>
  );
};

const SkeletonCard = () => (
  <div className="card animate-pulse p-5">
    <div className="flex gap-3">
      <div className="h-10 w-10 rounded-lg bg-ink-200" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-2/3 rounded bg-ink-200" />
        <div className="h-3 w-1/3 rounded bg-ink-100" />
      </div>
      <div className="h-8 w-20 rounded bg-ink-200" />
    </div>
    <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="space-y-2">
          <div className="h-2.5 w-16 rounded bg-ink-100" />
          <div className="h-3.5 w-28 rounded bg-ink-200" />
        </div>
      ))}
    </div>
  </div>
);

// ---------- page ----------

const ReceivedItems = () => {
  const [filters, setFilters] = useState(emptyFilters); // what the form shows
  const [applied, setApplied] = useState(emptyFilters); // what was last searched
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [showMore, setShowMore] = useState(false);

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchData = useCallback(async () => {
    if (applied.fromDate && applied.toDate && applied.toDate < applied.fromDate) {
      setError("To date cannot be before From date.");
      setRows([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await Api.get(ENDPOINT, { params: buildParams(applied, page, limit) });
      if (res.data?.success === false) {
        setError(res.data?.message || "Failed to fetch received items");
        setRows([]);
        return;
      }
      setRows(Array.isArray(res.data?.data) ? res.data.data : []);
      setPagination(res.data?.pagination || { total: 0, page, limit, totalPages: 0 });
    } catch (err) {
      console.error("Error fetching received items:", err);
      const msg = err?.response?.data?.message || err?.message || "Failed to fetch received items";
      setError(
        msg === "Access denied"
          ? `Access denied: the server does not allow the ${localStorage.getItem("roleName") || "current"} role to view received items yet.`
          : msg
      );
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [applied, page, limit]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const setField = (key, value) => setFilters((f) => ({ ...f, [key]: value }));

  const applyFilters = (e) => {
    e?.preventDefault();
    setPage(1);
    setApplied({ ...filters });
  };

  const applyPreset = (preset) => {
    const next = { ...filters, ...preset.range() };
    setFilters(next);
    setApplied(next);
    setPage(1);
  };

  const resetFilters = () => {
    const fresh = emptyFilters();
    setFilters(fresh);
    setApplied(fresh);
    setPage(1);
  };

  const activePreset = DATE_PRESETS.find((p) => {
    const r = p.range();
    return r.fromDate === applied.fromDate && r.toDate === applied.toDate;
  })?.key;

  const extraFilterCount = [
    ...MORE_TEXT_FILTERS.map((f) => applied[f.key]?.trim()),
    applied.itemSource,
    applied.poStatus,
    applied.damaged,
    applied.sortOrder !== "desc",
  ].filter(Boolean).length;

  // Summary of the rows on this page
  const pageQty = rows.reduce((s, r) => s + (Number(r.item?.receivedQty) || 0), 0);
  const pageDamaged = rows.reduce((s, r) => s + (Number(r.item?.damagedQty) || 0), 0);
  const pageValue = rows.reduce((s, r) => s + (Number(r.item?.rate) || 0) * (Number(r.item?.receivedQty) || 0), 0);
  const warehouseName = rows[0]?.purchaseOrder?.warehouseName;

  const rangeText = applied.toDate
    ? `${fmtDisplayDate(applied.fromDate)} – ${fmtDisplayDate(applied.toDate)}`
    : applied.fromDate === todayStr()
    ? "Today"
    : applied.fromDate === ALL_TIME_FROM
    ? "All time"
    : `Since ${fmtDisplayDate(applied.fromDate)}`;

  const totalPages = pagination.totalPages || 0;
  const firstRow = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const lastRow = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {/* <h1 className="text-xl font-bold text-ink-950">Daily Received Item</h1> */}
          <p className="inline-flex items-center gap-1 text-sm font-medium text-ink-600">
            <Warehouse className="h-3.5 w-3.5" /> {warehouseName || "Your warehouse"}
          </p>
        </div>
        <button type="button" onClick={fetchData} disabled={loading} className="btn-outline self-start sm:self-auto">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Inbox} label="Receipts" value={fmtNum(pagination.total)} hint={rangeText} />
        <StatTile icon={Boxes} label="Qty received" value={fmtNum(pageQty)} hint="on this page" tone="blue" />
        <StatTile
          icon={ShieldAlert}
          label="Damaged qty"
          value={fmtNum(pageDamaged)}
          hint="on this page"
          tone={pageDamaged > 0 ? "red" : "green"}
        />
        <StatTile icon={IndianRupee} label="Value" value={fmtMoney(pageValue)} hint="on this page, before GST" tone="green" />
      </div>

      {/* Filters */}
      <form onSubmit={applyFilters} className="card">
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => applyPreset(p)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  activePreset === p.key ? "bg-ink-950 text-brand-400" : "bg-ink-100 text-ink-700 hover:bg-ink-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="ri-from" className="label">From date</label>
              <input
                id="ri-from"
                type="date"
                value={filters.fromDate}
                max={filters.toDate || undefined}
                onChange={(e) => setField("fromDate", e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="ri-to" className="label">To date</label>
              <input
                id="ri-to"
                type="date"
                value={filters.toDate}
                min={filters.fromDate || undefined}
                onChange={(e) => setField("toDate", e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="ri-vendor" className="label">Vendor</label>
              <input
                id="ri-vendor"
                type="text"
                value={filters.vendorName}
                onChange={(e) => setField("vendorName", e.target.value)}
                placeholder="Vendor name"
                className="input"
              />
            </div>
            <div>
              <label htmlFor="ri-po" className="label">PO number</label>
              <input
                id="ri-po"
                type="text"
                value={filters.poNumber}
                onChange={(e) => setField("poNumber", e.target.value)}
                placeholder="PO number"
                className="input"
              />
            </div>
          </div>

          {showMore && (
            <div className="grid grid-cols-1 gap-3 border-t border-ink-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
              {MORE_TEXT_FILTERS.map((f) => (
                <div key={f.key}>
                  <label htmlFor={`ri-${f.key}`} className="label">{f.label}</label>
                  <input
                    id={`ri-${f.key}`}
                    type="text"
                    value={filters[f.key]}
                    onChange={(e) => setField(f.key, e.target.value)}
                    placeholder={f.placeholder}
                    className="input"
                  />
                </div>
              ))}
              <div>
                <label htmlFor="ri-source" className="label">Item type</label>
                <select id="ri-source" value={filters.itemSource} onChange={(e) => setField("itemSource", e.target.value)} className="input">
                  <option value="">All</option>
                  <option value="mysql">Raw material</option>
                  <option value="mongo">System / installation item</option>
                </select>
              </div>
              <div>
                <label htmlFor="ri-status" className="label">PO status</label>
                <select id="ri-status" value={filters.poStatus} onChange={(e) => setField("poStatus", e.target.value)} className="input">
                  <option value="">All</option>
                  {PO_STATUSES.map((s) => (
                    <option key={s} value={s}>{statusLabel(s)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ri-sort" className="label">Sort</label>
                <select id="ri-sort" value={filters.sortOrder} onChange={(e) => setField("sortOrder", e.target.value)} className="input">
                  <option value="desc">Newest first</option>
                  <option value="asc">Oldest first</option>
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 self-end rounded-lg border border-ink-300 px-3 py-2.5 text-sm font-medium text-ink-800 hover:bg-ink-50">
                <input
                  type="checkbox"
                  checked={filters.damaged}
                  onChange={(e) => setField("damaged", e.target.checked)}
                  className="h-4 w-4 rounded border-ink-300"
                />
                Only with damage
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={loading} className="btn-primary">
              <Search className="h-4 w-4" /> Search
            </button>
            <button type="button" onClick={() => setShowMore((s) => !s)} className="btn-outline">
              <SlidersHorizontal className="h-4 w-4" />
              {showMore ? "Fewer filters" : "More filters"}
              {extraFilterCount > 0 && (
                <span className="rounded-full bg-ink-950 px-1.5 text-[11px] font-bold text-brand-400">{extraFilterCount}</span>
              )}
            </button>
            <button type="button" onClick={resetFilters} disabled={loading} className="btn-ghost text-ink-600">
              <RotateCcw className="h-4 w-4" /> Reset
            </button>
          </div>
        </div>
      </form>

      {/* Results toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-600">
        <p>
          {pagination.total > 0 ? (
            <>
              Showing <b className="text-ink-900">{firstRow}–{lastRow}</b> of{" "}
              <b className="text-ink-900">{fmtNum(pagination.total)}</b> receipts
            </>
          ) : loading ? (
            "Loading receipts…"
          ) : (
            "No receipts"
          )}
        </p>
        <label className="flex items-center gap-2">
          Per page
          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="input w-auto py-1"
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>

      {/* Results */}
      {error ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <AlertCircle className="h-6 w-6" />
          </span>
          <p className="font-semibold text-ink-950">Couldn't load received items</p>
          <p className="text-sm text-red-600">{error}</p>
          <button type="button" onClick={fetchData} className="btn-outline mt-1">
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </div>
      ) : loading && rows.length === 0 ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink-100 text-ink-500">
            <Inbox className="h-6 w-6" />
          </span>
          <p className="font-semibold text-ink-950">No receipts found</p>
          <p className="max-w-sm text-sm text-ink-500">
            {activePreset === "today"
              ? "Nothing has been received today yet. Try a wider date range."
              : "Try a wider date range or clear some filters."}
          </p>
          {activePreset !== "all" && (
            <button type="button" onClick={() => applyPreset(DATE_PRESETS[3])} className="btn-outline mt-1">
              <CalendarDays className="h-4 w-4" /> Show all time
            </button>
          )}
        </div>
      ) : (
        <div className={`space-y-3 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {rows.map((r) => (
            <ReceiptCard key={r.id} r={r} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && !error && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-ink-600">
            Page <b className="text-ink-900">{pagination.page}</b> of <b className="text-ink-900">{totalPages}</b>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={loading || page <= 1}
              className="btn-outline"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={loading || page >= totalPages}
              className="btn-outline"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReceivedItems;
