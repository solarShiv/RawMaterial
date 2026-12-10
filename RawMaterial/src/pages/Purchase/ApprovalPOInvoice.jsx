import React, { useState, useEffect, useMemo } from "react";
import Api from "../../auth/Api";
import toast, { Toaster } from "react-hot-toast";
import { useSearchParams } from "react-router-dom";
import { OVERDUE_DAYS, PO_APPROVALS_EVENT } from "../../components/Notifications/poNotifications";
import {
  Check,
  X,
  RefreshCw,
  Search,
  Eye,
  FileText,
  Download,
  Package,
  Building2,
  Store,
  CalendarDays,
  Clock,
  Wallet,
  Timer,
  LayoutGrid,
  List,
  Loader2,
  CheckCircle2,
  ArrowUpDown,
  CheckCheck,
  AlertTriangle,
  BellRing,
} from "lucide-react";

const getCreatorId = (po) => po?.createdBy?.id || po?.createdBy?.name || "";
const getCreatorName = (po) => po?.createdBy?.name || "—";

const getInitials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("") || "?";

const formatMoney = (amount, currency) => {
  const n = parseFloat(amount) || 0;
  const cur = (currency || "INR").toUpperCase();
  const symbol = { INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥", CNY: "¥" }[cur];
  const value = n.toLocaleString(cur === "INR" ? "en-IN" : "en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return symbol ? `${symbol} ${value}` : `${cur} ${value}`;
};

const compactINR = (n) => {
  if (n >= 1e7) return `₹ ${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹ ${(n / 1e5).toFixed(2)} L`;
  return `₹ ${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
};

const daysSince = (date) => {
  if (!date) return 0;
  const diff = Date.now() - new Date(date).getTime();
  return Math.max(0, Math.floor(diff / 86400000));
};

const isOverdue = (po) => daysSince(po.poDate) >= OVERDUE_DAYS;

const ageInfo = (date) => {
  const d = daysSince(date);
  if (d >= OVERDUE_DAYS)
    return { label: `Overdue · ${d}d`, cls: "bg-red-50 text-red-700 ring-red-200", dot: "bg-red-500", overdue: true };
  if (d >= 4) return { label: `${d} days`, cls: "bg-orange-50 text-orange-700 ring-orange-200", dot: "bg-orange-500" };
  if (d >= 1) return { label: `${d} day${d > 1 ? "s" : ""}`, cls: "bg-ink-50 text-ink-700 ring-ink-200", dot: "bg-ink-400" };
  return { label: "Today", cls: "bg-green-50 text-green-700 ring-green-200", dot: "bg-green-500" };
};

const formatDate = (date) =>
  date
    ? new Date(date).toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" })
    : "—";

const SORTS = [
  { key: "oldest", label: "Oldest first" },
  { key: "newest", label: "Newest first" },
  { key: "high", label: "Amount: high to low" },
  { key: "low", label: "Amount: low to high" },
];

const Avatar = ({ name, size = "h-7 w-7 text-[10px]" }) => (
  <span
    className={`inline-flex shrink-0 items-center justify-center rounded-full bg-ink-100 font-semibold text-ink-700 ring-1 ring-ink-200 ${size}`}
    title={name}
  >
    {getInitials(name)}
  </span>
);

const AgeBadge = ({ date }) => {
  const a = ageInfo(date);
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${a.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${a.dot}`} />
      {a.label}
    </span>
  );
};

const ApprovalPOInvoice = () => {
  const [approvalData, setApprovalData] = useState([]);
  const [createdByFilter, setCreatedByFilter] = useState("all");
  const [ageFilter, setAgeFilter] = useState("all"); // all | overdue
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState({});
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [selectedPOs, setSelectedPOs] = useState(new Set());
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("oldest");
  const [view, setView] = useState("list");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [viewItemModal, setViewItemModal] = useState({
    isOpen: false,
    items: [],
    poNumber: "",
  });

  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    fetchApprovalData();
  }, []);

  // Deep links from the notification bell: ?filter=overdue or ?search=PO-NUMBER
  useEffect(() => {
    const filter = searchParams.get("filter");
    const search = searchParams.get("search");
    if (!filter && search === null) return;
    setAgeFilter(filter === "overdue" ? "overdue" : "all");
    setSearchTerm(search || "");
    setCreatedByFilter("all");
    setSelectedPOs(new Set());
    setSearchParams({}, { replace: true }); // consume params so a refresh doesn't re-apply them
  }, [searchParams, setSearchParams]);

  // Keep the header bell in sync after load / approve / decline
  useEffect(() => {
    if (!lastUpdated) return;
    window.dispatchEvent(new CustomEvent(PO_APPROVALS_EVENT, { detail: approvalData }));
  }, [approvalData, lastUpdated]);

  // Close drawer on Escape
  useEffect(() => {
    if (!viewItemModal.isOpen) return;
    const onKey = (e) => e.key === "Escape" && closeItemModal();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewItemModal.isOpen]);

  const creators = useMemo(() => {
    const map = new Map();
    approvalData.forEach((po) => {
      const id = getCreatorId(po);
      if (!id) return;
      const entry = map.get(id) || { id, name: getCreatorName(po), count: 0 };
      entry.count += 1;
      map.set(id, entry);
    });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [approvalData]);

  useEffect(() => {
    if (createdByFilter !== "all" && !creators.some((c) => c.id === createdByFilter)) {
      setCreatedByFilter("all");
    }
  }, [creators, createdByFilter]);

  const overduePOs = useMemo(
    () => approvalData.filter(isOverdue).sort((a, b) => daysSince(b.poDate) - daysSince(a.poDate)),
    [approvalData],
  );

  useEffect(() => {
    // Wait until data has loaded, so a ?filter=overdue deep link isn't reset on first render
    if (lastUpdated && !loading && ageFilter === "overdue" && overduePOs.length === 0) setAgeFilter("all");
  }, [overduePOs.length, ageFilter, lastUpdated, loading]);

  const visibleData = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = approvalData.filter((po) => {
      if (createdByFilter !== "all" && getCreatorId(po) !== createdByFilter) return false;
      if (ageFilter === "overdue" && !isOverdue(po)) return false;
      if (!q) return true;
      return [po.poNumber, po.companyName, po.vendorName, getCreatorName(po)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
    const amt = (po) => parseFloat(po.grandTotal) || 0;
    const time = (po) => new Date(po.poDate).getTime() || 0;
    return [...filtered].sort((a, b) => {
      if (sortBy === "newest") return time(b) - time(a);
      if (sortBy === "high") return amt(b) - amt(a);
      if (sortBy === "low") return amt(a) - amt(b);
      return time(a) - time(b);
    });
  }, [approvalData, createdByFilter, ageFilter, searchTerm, sortBy]);

  const stats = useMemo(() => {
    const total = approvalData.reduce((s, po) => s + (parseFloat(po.grandTotal) || 0), 0);
    const overdueTotal = overduePOs.reduce((s, po) => s + (parseFloat(po.grandTotal) || 0), 0);
    const avgAge = approvalData.length
      ? Math.round(approvalData.reduce((s, po) => s + daysSince(po.poDate), 0) / approvalData.length)
      : 0;
    return { total, overdueTotal, avgAge };
  }, [approvalData, overduePOs]);

  const selectedTotal = useMemo(
    () =>
      approvalData
        .filter((po) => selectedPOs.has(po.poId))
        .reduce((s, po) => s + (parseFloat(po.grandTotal) || 0), 0),
    [approvalData, selectedPOs],
  );

  const clearSelection = () => setSelectedPOs(new Set());

  const handleCreatedByChange = (value) => {
    setCreatedByFilter(value);
    clearSelection(); // avoid bulk actions on hidden rows
  };

  const handleSearchChange = (value) => {
    setSearchTerm(value);
    clearSelection();
  };

  const handleAgeFilterChange = (value) => {
    setAgeFilter(value);
    clearSelection();
  };

  // Overdue notification after each load
  const notifyOverdue = (data) => {
    const overdue = data.filter(isOverdue);
    if (overdue.length === 0) return;
    const oldest = Math.max(...overdue.map((po) => daysSince(po.poDate)));
    toast.custom(
      (t) => (
        <div
          className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-lg ${
            t.visible ? "animate-slideDown" : "opacity-0"
          }`}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
            <BellRing className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-ink-950">
              {overdue.length} PO{overdue.length > 1 ? "s" : ""} overdue for approval
            </div>
            <div className="mt-0.5 text-xs text-ink-600">
              Pending {OVERDUE_DAYS}+ days · oldest {oldest} days
            </div>
            <button
              onClick={() => {
                handleAgeFilterChange("overdue");
                toast.dismiss(t.id);
              }}
              className="mt-2 text-xs font-semibold text-red-700 hover:text-red-800"
            >
              Review overdue POs →
            </button>
          </div>
          <button onClick={() => toast.dismiss(t.id)} className="text-ink-400 hover:text-ink-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      ),
      { id: "po-overdue", duration: 8000, position: "top-right" },
    );
  };

  const fetchApprovalData = async () => {
    setLoading(true);
    try {
      const response = await Api.get(`/admin/getPOsForApproval`);
      const data = response?.data?.data || [];
      setApprovalData(data);
      setSelectedPOs(new Set());
      setLastUpdated(new Date());
      setBannerDismissed(false);
      notifyOverdue(data);
    } catch (error) {
      console.log("Error fetching Approval PO Data:", error?.response?.data?.message || error?.message);
      alert("Failed to fetch Approval PO Data: " + (error?.response?.data?.message || error?.message));
    } finally {
      setLoading(false);
    }
  };

  // Open PDF in new tab
  const openPdfInNewTab = async (poId, poNumber) => {
    try {
      const response = await Api.get(`/admin/previewPOPdf?poId=${poId}`, {
        responseType: "blob",
      });
      const blob = new Blob([response.data], { type: "application/pdf" });
      const pdfUrl = URL.createObjectURL(blob);

      const newWindow = window.open();
      if (newWindow) {
        newWindow.document.write(`
          <html>
            <head>
              <title>PO-${poNumber}</title>
              <style>
                body { margin: 0; padding: 0; }
                .pdf-container { width: 100%; height: 100vh; }
                iframe { width: 100%; height: 100%; border: none; }
              </style>
            </head>
            <body>
              <div class="pdf-container">
                <iframe src="${pdfUrl}" title="PO-${poNumber}"></iframe>
              </div>
              <script>
                window.addEventListener('beforeunload', function() {
                  URL.revokeObjectURL("${pdfUrl}");
                });
              </script>
            </body>
          </html>
        `);
        newWindow.focus();
        return { window: newWindow, blobUrl: pdfUrl };
      }
    } catch (error) {
      console.error("Error loading PDF:", error);
      alert("Failed to load PDF. Please try again.");

      const errorWindow = window.open();
      if (errorWindow) {
        errorWindow.document.write(`
          <html>
            <head><title>Error Loading PDF</title></head>
            <body style="font-family: Arial, sans-serif; padding: 20px;">
              <h2 style="color: #d32f2f;">Failed to Load PDF</h2>
              <p>Unable to load the PDF document for PO: ${poNumber}</p>
              <p>Error: ${error.message || "Unknown error"}</p>
              <button onclick="window.close()" style="padding: 10px 20px; background: #f44336; color: white; border: none; border-radius: 4px; cursor: pointer;">
                Close Window
              </button>
            </body>
          </html>
        `);
        errorWindow.focus();
      }
    }
  };

  const downloadPdf = async (poId, poNumber) => {
    try {
      const response = await Api.get(`/admin/previewPOPdf?poId=${poId}`, {
        responseType: "blob",
      });
      const blob = new Blob([response.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${poNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(url), 100);
    } catch (error) {
      console.error("Error downloading PDF:", error);
      alert("Failed to download PDF. Please try again.");
    }
  };

  const handleSelectPO = (poId) => {
    const newSelected = new Set(selectedPOs);
    if (newSelected.has(poId)) newSelected.delete(poId);
    else newSelected.add(poId);
    setSelectedPOs(newSelected);
  };

  const allVisibleSelected = visibleData.length > 0 && visibleData.every((po) => selectedPOs.has(po.poId));

  const handleSelectAll = () => {
    if (allVisibleSelected) clearSelection();
    else setSelectedPOs(new Set(visibleData.map((po) => po.poId)));
  };

  const openItemModal = (items, poNumber) => {
    setViewItemModal({ isOpen: true, items: items || [], poNumber });
  };

  const closeItemModal = () => {
    setViewItemModal({ isOpen: false, items: [], poNumber: "" });
  };

  const handleApprovalAction = async (poId, status) => {
    if (!window.confirm(`Are you sure you want to ${status.toLowerCase()} this PO?`)) return;

    setActionLoading((prev) => ({ ...prev, [poId]: status }));
    try {
      const response = await Api.put("/admin/poApprovalAction", {
        poId,
        status: status.toUpperCase(),
      });

      if (response.data.success) {
        alert(`PO ${status.toLowerCase()} successfully!`);
        setApprovalData((prev) => prev.filter((po) => po.poId !== poId));
        const newSelected = new Set(selectedPOs);
        newSelected.delete(poId);
        setSelectedPOs(newSelected);
      } else {
        throw new Error(response.data.message || "Action failed");
      }
    } catch (error) {
      console.error(`Error ${status.toLowerCase()}ing PO:`, error);
      alert(
        `Failed to ${status.toLowerCase()} PO: ` +
          (error?.response?.data?.message || error?.message || "Unknown error"),
      );
    } finally {
      setActionLoading((prev) => ({ ...prev, [poId]: false }));
    }
  };

  const handleBulkApprovalAction = async (status) => {
    if (selectedPOs.size === 0) {
      alert("Please select at least one PO to perform bulk action.");
      return;
    }
    if (!window.confirm(`Are you sure you want to ${status.toLowerCase()} ${selectedPOs.size} selected PO(s)?`)) {
      return;
    }

    setBulkActionLoading(status);
    const promises = Array.from(selectedPOs).map((poId) =>
      Api.put("/admin/poApprovalAction", { poId, status: status.toUpperCase() }),
    );

    try {
      const results = await Promise.all(promises);
      const failedActions = results.filter((result) => !result.data.success);
      if (failedActions.length > 0) {
        throw new Error(`${failedActions.length} action(s) failed`);
      }
      alert(`Successfully ${status.toLowerCase()}ed ${selectedPOs.size} PO(s)!`);
      setApprovalData((prev) => prev.filter((po) => !selectedPOs.has(po.poId)));
      clearSelection();
    } catch (error) {
      console.error(`Error in bulk ${status.toLowerCase()}:`, error);
      alert(
        `Failed to ${status.toLowerCase()} some POs: ` +
          (error?.response?.data?.message || error?.message || "Unknown error"),
      );
    } finally {
      setBulkActionLoading(false);
    }
  };

  const isRowSelected = (poId) => selectedPOs.has(poId);

  // Clicking anywhere on a card/row toggles selection, except on its own buttons/inputs
  // or when the user is selecting text to copy.
  const handleContainerClick = (e, poId) => {
    if (e.target.closest("button, a, input, select, textarea, label")) return;
    if (window.getSelection()?.toString()) return;
    handleSelectPO(poId);
  };

  // ---------- Building blocks ----------
  const DocLinks = ({ po }) => (
    <div className="flex items-center gap-1">
      <button
        onClick={() => openItemModal(po.items, po.poNumber)}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-700 hover:bg-ink-100"
        title="View items"
      >
        <Package className="h-3.5 w-3.5" />
        {po.items?.length || 0}
      </button>
      <button
        onClick={() => openPdfInNewTab(po.poId, po.poNumber)}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-700 hover:bg-ink-100"
        title="View PDF"
      >
        <Eye className="h-3.5 w-3.5" />
        PDF
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation();
          downloadPdf(po.poId, po.poNumber);
        }}
        className="inline-flex items-center rounded-md p-1 text-ink-500 hover:bg-ink-100 hover:text-ink-900"
        title="Download PDF"
      >
        <Download className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  const ActionButtons = ({ po, full = false }) => {
    const busy = actionLoading[po.poId];
    const disabled = !!busy || selectedPOs.size > 0;
    return (
      <div className={`flex gap-2 ${full ? "w-full" : ""}`}>
        <button
          onClick={() => handleApprovalAction(po.poId, "REJECTED")}
          disabled={disabled}
          className={`btn border border-ink-200 bg-white py-1.5 text-ink-700 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40 ${full ? "flex-1" : ""}`}
        >
          {busy === "REJECTED" ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
          Decline
        </button>
        <button
          onClick={() => handleApprovalAction(po.poId, "APPROVED")}
          disabled={disabled}
          className={`btn bg-ink-950 py-1.5 text-white hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-40 ${full ? "flex-1" : ""}`}
        >
          {busy === "APPROVED" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          Approve
        </button>
      </div>
    );
  };

  const kpis = [
    {
      key: "all",
      label: "Pending approval",
      value: approvalData.length,
      sub: `${creators.length} requester${creators.length === 1 ? "" : "s"}`,
      icon: FileText,
    },
    { key: "value", label: "Total value", value: compactINR(stats.total), sub: "Across pending POs", icon: Wallet },
    {
      key: "overdue",
      label: `Overdue (${OVERDUE_DAYS}+ days)`,
      value: overduePOs.length,
      sub: overduePOs.length ? compactINR(stats.overdueTotal) : "None overdue",
      icon: AlertTriangle,
      danger: overduePOs.length > 0,
    },
    { key: "age", label: "Average wait", value: `${stats.avgAge} d`, sub: "Since PO date", icon: Timer },
  ];

  // ---------- Loading ----------
  if (loading && approvalData.length === 0) {
    return (
      <div className="page space-y-5">
        <div className="h-12 w-72 animate-pulse rounded-lg bg-ink-100" />
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card h-24 animate-pulse bg-ink-50" />
          ))}
        </div>
        <div className="card h-80 animate-pulse bg-ink-50" />
      </div>
    );
  }

  const showBanner = overduePOs.length > 0 && !bannerDismissed;

  return (
    <div className="page space-y-5 pb-28">
      <Toaster />

      {/* ===== Header ===== */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-950">Purchase Order Approvals</h1>
          <p className="mt-0.5 text-sm text-ink-500">
            Review pending purchase orders and approve or decline them.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {lastUpdated && (
            <span className="hidden text-xs text-ink-500 sm:inline">
              Updated {lastUpdated.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          <button onClick={fetchApprovalData} disabled={loading} className="btn-outline py-2">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* ===== Overdue alert ===== */}
      {showBanner && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-200 border-l-4 border-l-red-500 bg-red-50/60 p-4 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-red-900">
                {overduePOs.length} purchase order{overduePOs.length > 1 ? "s have" : " has"} been pending for{" "}
                {OVERDUE_DAYS}+ days
              </div>
              <div className="mt-0.5 text-sm text-red-800/80">
                Total {compactINR(stats.overdueTotal)} · Oldest:{" "}
                <span className="font-mono font-medium">{overduePOs[0].poNumber}</span> (
                {daysSince(overduePOs[0].poDate)} days, {overduePOs[0].vendorName || "—"})
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:shrink-0">
            {ageFilter !== "overdue" ? (
              <button
                onClick={() => handleAgeFilterChange("overdue")}
                className="btn bg-red-600 py-1.5 text-white hover:bg-red-700"
              >
                Review overdue
              </button>
            ) : (
              <button
                onClick={() => handleAgeFilterChange("all")}
                className="btn border border-red-200 bg-white py-1.5 text-red-700 hover:bg-red-50"
              >
                Show all POs
              </button>
            )}
            <button
              onClick={() => setBannerDismissed(true)}
              className="rounded-md p-1.5 text-red-700/70 hover:bg-red-100 hover:text-red-800"
              title="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ===== KPIs ===== */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          const clickable = k.key === "overdue" && overduePOs.length > 0;
          const active = clickable && ageFilter === "overdue";
          const Tag = clickable ? "button" : "div";
          return (
            <Tag
              key={k.key}
              onClick={clickable ? () => handleAgeFilterChange(active ? "all" : "overdue") : undefined}
              className={`card px-4 py-4 text-left transition-colors ${
                clickable ? "hover:border-red-300" : ""
              } ${active ? "border-red-400 ring-1 ring-red-400" : ""}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-ink-500">{k.label}</span>
                <Icon className={`h-4 w-4 ${k.danger ? "text-red-500" : "text-ink-400"}`} />
              </div>
              <div className={`mt-2 text-2xl font-semibold tabular-nums ${k.danger ? "text-red-600" : "text-ink-950"}`}>
                {k.value}
              </div>
              <div className="mt-0.5 text-xs text-ink-500">{k.sub}</div>
            </Tag>
          );
        })}
      </div>

      {/* ===== Toolbar + content ===== */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search by PO number, company, vendor or requester"
              className="input w-full pl-9 pr-9"
            />
            {searchTerm && (
              <button
                onClick={() => handleSearchChange("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-400 hover:text-ink-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={createdByFilter}
              onChange={(e) => handleCreatedByChange(e.target.value)}
              className="input w-auto"
              title="Created by"
            >
              <option value="all">All requesters ({approvalData.length})</option>
              {creators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>

            <div className="flex rounded-lg border border-ink-200 p-0.5 text-sm">
              {[
                { key: "all", label: "All" },
                { key: "overdue", label: `Overdue (${overduePOs.length})` },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => handleAgeFilterChange(f.key)}
                  disabled={f.key === "overdue" && overduePOs.length === 0}
                  className={`rounded-md px-3 py-1 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    ageFilter === f.key
                      ? f.key === "overdue"
                        ? "bg-red-600 text-white"
                        : "bg-ink-950 text-white"
                      : "text-ink-600 hover:text-ink-950"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="input w-auto pl-9">
                {SORTS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex rounded-lg border border-ink-200 p-0.5">
              {[
                { key: "list", icon: List, label: "Table view" },
                { key: "grid", icon: LayoutGrid, label: "Card view" },
              ].map((v) => {
                const Icon = v.icon;
                return (
                  <button
                    key={v.key}
                    onClick={() => setView(v.key)}
                    title={v.label}
                    className={`rounded-md p-1.5 transition-colors ${
                      view === v.key ? "bg-ink-100 text-ink-950" : "text-ink-400 hover:text-ink-900"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {approvalData.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-green-600">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <h3 className="mt-3 text-base font-semibold text-ink-900">No pending approvals</h3>
            <p className="mt-1 text-sm text-ink-500">All purchase orders have been processed.</p>
          </div>
        ) : visibleData.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <Search className="h-7 w-7 text-ink-300" />
            <h3 className="mt-3 text-sm font-semibold text-ink-800">No purchase orders match the current filters</h3>
            <button
              onClick={() => {
                handleCreatedByChange("all");
                handleSearchChange("");
                handleAgeFilterChange("all");
              }}
              className="mt-2 text-sm font-medium text-ink-700 underline underline-offset-2 hover:text-ink-950"
            >
              Clear filters
            </button>
          </div>
        ) : view === "list" ? (
          /* ---------- Table ---------- */
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-ink-50/70 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                <tr>
                  <th className="w-10 py-3 pl-4 pr-2">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={handleSelectAll}
                      className="h-4 w-4 rounded border-ink-300 text-ink-950 focus:ring-ink-400/40"
                    />
                  </th>
                  <th className="px-3 py-3">Purchase order</th>
                  <th className="px-3 py-3">Vendor</th>
                  <th className="px-3 py-3">Requested by</th>
                  <th className="px-3 py-3 text-right">Amount</th>
                  <th className="px-3 py-3">PO date</th>
                  <th className="px-3 py-3">Documents</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {visibleData.map((po) => {
                  const selected = isRowSelected(po.poId);
                  const overdue = isOverdue(po);
                  return (
                    <tr
                      key={po.poId}
                      onClick={(e) => handleContainerClick(e, po.poId)}
                      className={`cursor-pointer transition-colors ${
                        selected ? "bg-brand-50" : overdue ? "bg-red-50/30 hover:bg-red-50/60" : "hover:bg-ink-50/70"
                      }`}
                    >
                      <td
                        className={`py-3 pl-4 pr-2 ${overdue ? "border-l-2 border-l-red-500" : "border-l-2 border-l-transparent"}`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => handleSelectPO(po.poId)}
                          className="h-4 w-4 rounded border-ink-300 text-ink-950 focus:ring-ink-400/40"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono text-[13px] font-semibold text-ink-950">{po.poNumber}</div>
                        <div className="text-xs text-ink-500">{po.companyName}</div>
                      </td>
                      <td className="px-3 py-3 text-ink-800">{po.vendorName}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <Avatar name={getCreatorName(po)} size="h-6 w-6 text-[10px]" />
                          <span className="whitespace-nowrap text-ink-800">{getCreatorName(po)}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-ink-950">
                        {formatMoney(po.grandTotal, po.currency)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="whitespace-nowrap text-ink-800">{formatDate(po.poDate)}</div>
                        <div className="mt-1">
                          <AgeBadge date={po.poDate} />
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <DocLinks po={po} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">
                          {selected ? (
                            <span className="text-xs text-ink-500">Selected</span>
                          ) : (
                            <ActionButtons po={po} />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* ---------- Cards ---------- */
          <div className="grid gap-4 bg-ink-50/40 p-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleData.map((po) => {
              const selected = isRowSelected(po.poId);
              const overdue = isOverdue(po);
              const items = po.items || [];
              return (
                <article
                  key={po.poId}
                  onClick={(e) => handleContainerClick(e, po.poId)}
                  className={`relative flex cursor-pointer flex-col rounded-xl border bg-white transition-shadow hover:shadow-md ${
                    selected
                      ? "border-brand-400 ring-1 ring-brand-400"
                      : overdue
                        ? "border-red-200"
                        : "border-ink-200"
                  }`}
                >
                  {overdue && <div className="absolute inset-y-0 left-0 w-1 rounded-l-xl bg-red-500" />}

                  <div className="flex items-start gap-3 p-4 pb-3">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => handleSelectPO(po.poId)}
                      className="mt-0.5 h-4 w-4 rounded border-ink-300 text-ink-950 focus:ring-ink-400/40"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate font-mono text-sm font-semibold text-ink-950">{po.poNumber}</h3>
                        <AgeBadge date={po.poDate} />
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-500">
                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{po.companyName || "—"}</span>
                      </div>
                    </div>
                  </div>

                  <dl className="mx-4 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-ink-100 py-3 text-sm">
                    <div className="col-span-2">
                      <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-500">Amount</dt>
                      <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink-950">
                        {formatMoney(po.grandTotal, po.currency)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-ink-500">
                        <Store className="h-3 w-3" /> Vendor
                      </dt>
                      <dd className="mt-0.5 truncate text-ink-800">{po.vendorName || "—"}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-ink-500">
                        <CalendarDays className="h-3 w-3" /> PO date
                      </dt>
                      <dd className="mt-0.5 text-ink-800">{formatDate(po.poDate)}</dd>
                    </div>
                  </dl>

                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar name={getCreatorName(po)} />
                      <span className="truncate text-xs text-ink-700">{getCreatorName(po)}</span>
                    </div>
                    <DocLinks po={po} />
                  </div>

                  {items.length > 0 && (
                    <div className="px-4 pb-3 text-xs text-ink-500">
                      <span className="line-clamp-1">
                        {items
                          .slice(0, 3)
                          .map((it) => it.itemName)
                          .join(", ")}
                        {items.length > 3 && ` +${items.length - 3} more`}
                      </span>
                    </div>
                  )}

                  <div className="mt-auto border-t border-ink-100 p-3">
                    {selected ? (
                      <div className="flex items-center justify-center gap-2 py-1.5 text-sm text-ink-600">
                        <CheckCheck className="h-4 w-4" />
                        Selected for bulk action
                      </div>
                    ) : (
                      <ActionButtons po={po} full />
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {visibleData.length > 0 && (
          <div className="flex items-center justify-between border-t border-ink-100 px-4 py-3 text-xs text-ink-500">
            <span>
              Showing <b className="text-ink-800">{visibleData.length}</b> of {approvalData.length} purchase orders
            </span>
            {view === "grid" && (
              <button onClick={handleSelectAll} className="font-medium text-ink-700 hover:text-ink-950">
                {allVisibleSelected ? "Deselect all" : "Select all shown"}
              </button>
            )}
          </div>
        )}
      </section>

      {/* ===== Bulk action bar ===== */}
      {selectedPOs.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="flex w-full max-w-3xl flex-col gap-3 rounded-xl border border-ink-200 bg-white px-4 py-3 shadow-xl sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-3">
              <span className="flex h-8 min-w-8 items-center justify-center rounded-md bg-ink-950 px-2 text-sm font-semibold text-white">
                {selectedPOs.size}
              </span>
              <div className="leading-tight">
                <div className="text-sm font-semibold text-ink-950">
                  purchase order{selectedPOs.size > 1 ? "s" : ""} selected
                </div>
                <div className="text-xs text-ink-500">Total {compactINR(selectedTotal)}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={clearSelection}
                disabled={!!bulkActionLoading}
                className="btn py-1.5 text-ink-600 hover:bg-ink-100 disabled:opacity-50"
              >
                Clear
              </button>
              <button
                onClick={() => handleBulkApprovalAction("REJECTED")}
                disabled={!!bulkActionLoading}
                className="btn border border-ink-200 bg-white py-1.5 text-ink-700 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
              >
                {bulkActionLoading === "REJECTED" ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                Decline
              </button>
              <button
                onClick={() => handleBulkApprovalAction("APPROVED")}
                disabled={!!bulkActionLoading}
                className="btn bg-ink-950 py-1.5 text-white hover:bg-ink-800 disabled:opacity-50"
              >
                {bulkActionLoading === "APPROVED" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCheck className="h-4 w-4" />
                )}
                Approve selected
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Items drawer ===== */}
      {viewItemModal.isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-ink-950/40" onClick={closeItemModal} />
          <aside className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-ink-500">Line items</div>
                <h3 className="mt-0.5 font-mono text-base font-semibold text-ink-950">{viewItemModal.poNumber}</h3>
              </div>
              <button onClick={closeItemModal} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto">
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 bg-ink-50 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                  <tr>
                    <th className="w-10 px-5 py-2.5">#</th>
                    <th className="px-2 py-2.5">Item</th>
                    <th className="px-5 py-2.5 text-right">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {viewItemModal.items.map((item, index) => (
                    <tr key={item.id || index}>
                      <td className="px-5 py-3 text-ink-400">{index + 1}</td>
                      <td className="px-2 py-3 text-ink-900">{item.itemName}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">
                        <span className="font-semibold text-ink-950">{item.quantity}</span>{" "}
                        <span className="text-xs text-ink-500">{item.unit}</span>
                      </td>
                    </tr>
                  ))}
                  {viewItemModal.items.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-5 py-10 text-center text-ink-500">
                        No items in this PO
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <footer className="flex items-center justify-between border-t border-ink-100 px-5 py-3">
              <span className="text-xs text-ink-500">{viewItemModal.items.length} item(s)</span>
              <button onClick={closeItemModal} className="btn-outline py-1.5">
                Close
              </button>
            </footer>
          </aside>
        </div>
      )}
    </div>
  );
};

export default ApprovalPOInvoice;
