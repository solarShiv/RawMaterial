import React, { useCallback, useEffect, useMemo, useState } from "react";
import { MdAdd, MdCheck, MdClose, MdExpandLess, MdExpandMore, MdPlayCircleOutline, MdRefresh } from "react-icons/md";
import Api from "../../auth/Api";
import { useUser } from "../../Context/UserContext";
import SearchableSelect from "../../components/dropdown/SearchableSelect";
import {
  approveIssueRequest,
  listEquipment,
  listIssueRequests,
  rejectIssueRequest,
} from "./contractorApi";
import {
  ISSUE_CREATE_ROLES,
  ISSUE_DECIDE_ROLES,
  ISSUE_STATUS_BADGE,
  ISSUE_STATUS_LABEL,
  PAGE_SIZES,
  formatDateTime,
  formatQty,
  isTokenExpired,
  toFileUrl,
} from "./helpers";
import { ErrorBox, PaginationFooter, Spinner } from "./shared";
import NewIssueRequestModal from "./NewIssueRequestModal";

const STATUS_TABS = [
  { value: "Pending", label: "Pending" },
  { value: "Approved", label: "Approved" },
  { value: "Reject", label: "Rejected" },
  { value: "", label: "All" },
];

const StatusBadge = ({ status }) => (
  <span className={ISSUE_STATUS_BADGE[status] || "badge-gray"}>{ISSUE_STATUS_LABEL[status] || status}</span>
);

const materialSummary = (lines = []) => {
  if (!lines.length) return "—";
  const first = `${lines[0].name} · ${formatQty(lines[0].quantity)} ${lines[0].unit || ""}`.trim();
  return lines.length > 1 ? `${first} +${lines.length - 1} more` : first;
};

const LinesTable = ({ lines = [] }) => (
  <table className="table table-compact table-light">
    <thead>
      <tr>
        <th>#</th>
        <th>Material</th>
        <th className="num">Quantity</th>
      </tr>
    </thead>
    <tbody>
      {lines.map((l, i) => (
        <tr key={l.rawMaterialId || i}>
          <td className="text-ink-500">{i + 1}</td>
          <td>{l.name || l.rawMaterialId}</td>
          <td className="num">
            {formatQty(l.quantity)} {l.unit}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

// Approve or reject — both are final, so both confirm first
const DecisionModal = ({ kind, request, busy, error, onCancel, onConfirm }) => {
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const isReject = kind === "reject";

  const submit = () => {
    if (isReject && !reason.trim()) {
      const msg = "Please give a reason. It is saved as the record of why this was refused.";
      alert(msg);
      setReasonError(msg);
      return;
    }
    onConfirm(reason.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="card flex max-h-[90vh] w-full max-w-lg flex-col">
        <div className="card-header">
          <div>
            <h2 className="card-title">{isReject ? "Reject request?" : "Approve request?"}</h2>
            <p className="card-subtitle">
              {request.equipmentName} · {request.equipmentNumber}
              {request.contractorName ? ` · ${request.contractorName}` : ""}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onCancel} disabled={busy} aria-label="Close">
            <MdClose size={20} />
          </button>
        </div>
        <div className="card-body space-y-4 overflow-y-auto">
          <div className="table-wrap">
            <LinesTable lines={request.rawMaterialIssued} />
          </div>
          {isReject ? (
            <div>
              <label htmlFor="reject-reason" className="label label-required">Reason</label>
              <textarea
                id="reject-reason"
                className={`input ${reasonError ? "input-error" : ""}`}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonError("");
                }}
                placeholder="e.g. Not budgeted this month"
                disabled={busy}
                autoFocus
              />
              {reasonError ? (
                <p className="error-text">{reasonError}</p>
              ) : (
                <p className="help-text">Replaces the storekeeper's remark. No stock moves.</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-ink-700">
              These quantities will be <span className="font-semibold">deducted from warehouse stock</span> now.
              An approved request cannot be changed or undone.
            </p>
          )}
          {error && <ErrorBox>{error}</ErrorBox>}
        </div>
        <div className="card-footer sm:justify-end">
          <button type="button" className="btn-outline" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={isReject ? "btn-danger" : "btn-success"} onClick={submit} disabled={busy}>
            {busy ? "Saving…" : isReject ? "Reject" : "Approve"}
          </button>
        </div>
      </div>
    </div>
  );
};

const IssueRequests = () => {
  const { user, logout } = useUser();
  const canDecide = ISSUE_DECIDE_ROLES.includes(user?.role);
  const canCreate = ISSUE_CREATE_ROLES.includes(user?.role);
  const handleAuthExpired = useCallback(() => logout(), [logout]);

  const [showNewRequest, setShowNewRequest] = useState(false);
  const [highlightId, setHighlightId] = useState(null); // row just created via the modal

  // Approvers land on the queue; storekeepers on all their requests
  const [status, setStatus] = useState(canDecide ? "Pending" : "");
  const [equipmentFilter, setEquipmentFilter] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [reloadKey, setReloadKey] = useState(0);

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState("green");
  const [expanded, setExpanded] = useState(() => new Set());

  const [equipment, setEquipment] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  const [decision, setDecision] = useState(null); // { kind: "approve" | "reject", request }
  const [deciding, setDeciding] = useState(false);
  const [decisionError, setDecisionError] = useState("");

  useEffect(() => {
    listEquipment({ limit: 100 })
      .then((b) => setEquipment(b.data || []))
      .catch((err) => isTokenExpired(err) && handleAuthExpired());
    if (canDecide) {
      // warehouseId filter is honoured only for Purchase/Admin
      Api.get("/purchase/warehouses")
        .then((res) => setWarehouses(res?.data?.data || []))
        .catch(() => setWarehouses([]));
    }
  }, [canDecide, handleAuthExpired]);

  const equipmentOptions = useMemo(
    () => [
      { id: "", name: "All equipment" },
      ...equipment.map((e) => ({ id: e.id, name: `${e.name} · ${e.equipment_number}`, hint: e.contractorName || undefined })),
    ],
    [equipment]
  );
  const warehouseOptions = useMemo(
    () => [
      { id: "", name: "All warehouses" },
      ...warehouses.map((w) => ({ id: String(w._id ?? w.id), name: w.warehouseName })),
    ],
    [warehouses]
  );
  const warehouseName = (id) => warehouses.find((w) => String(w._id ?? w.id) === String(id))?.warehouseName;

  useEffect(() => {
    setPage(1);
  }, [status, equipmentFilter, warehouseFilter, limit]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    listIssueRequests({ page, limit, status, equipment_id: equipmentFilter, warehouseId: canDecide ? warehouseFilter : "" })
      .then((body) => {
        if (cancelled) return;
        setRows(body.data || []);
        setPagination(body.pagination || { total: 0, page, limit, totalPages: 0 });
      })
      .catch((err) => {
        if (cancelled) return;
        if (isTokenExpired(err)) return handleAuthExpired();
        alert(err.message);
        setError(err.message);
        setRows([]);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [page, limit, status, equipmentFilter, warehouseFilter, canDecide, reloadKey, handleAuthExpired]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const showNotice = (msg, tone = "green") => {
    setNoticeTone(tone);
    setNotice(msg);
  };

  const toggle = (id) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const applyDecided = (saved) => {
    if (status === "Pending") {
      // It no longer belongs in the queue
      setRows((rs) => rs.filter((r) => r.id !== saved.id));
      setPagination((p) => {
        const total = Math.max(0, p.total - 1);
        return { ...p, total, totalPages: Math.ceil(total / p.limit) };
      });
      if (rows.length === 1 && page > 1) setPage((p) => p - 1);
    } else {
      setRows((rs) => rs.map((r) => (r.id === saved.id ? saved : r)));
    }
  };

  const handleDecision = async (reason) => {
    const { kind, request } = decision;
    setDeciding(true);
    setDecisionError("");
    try {
      const body =
        kind === "approve" ? await approveIssueRequest(request.id) : await rejectIssueRequest(request.id, reason);
      setDecision(null);
      showNotice(
        body.message ||
          (kind === "approve" ? "Request approved — stock deducted." : "Request rejected.")
      );
      if (body.data) applyDecided(body.data);
      else setReloadKey((k) => k + 1);
    } catch (err) {
      if (isTokenExpired(err)) return handleAuthExpired();
      if (err.status === 409 && err.message.startsWith("Insufficient stock")) {
        // Still Pending and nothing moved — keep the row so it can be retried later
        const msg = `${err.message} The request stays pending; try again once stock is replenished.`;
        alert(msg);
        setDecisionError(msg);
      } else if (err.status === 409) {
        // Someone else decided it first
        setDecision(null);
        alert(err.message);
        showNotice(err.message, "orange");
        setReloadKey((k) => k + 1);
      } else {
        alert(err.message);
        setDecisionError(err.message);
      }
    } finally {
      setDeciding(false);
    }
  };

  const handleCreated = (record, message) => {
    setShowNewRequest(false);
    showNotice(message);
    if (record?.id) {
      setHighlightId(record.id);
      setExpanded((s) => new Set(s).add(record.id));
    }
    // New requests are Pending and newest first: show them on page 1 of a list that includes them
    if (status !== "" && status !== "Pending") setStatus("");
    setPage(1);
    setReloadKey((k) => k + 1);
  };

  const { total, totalPages } = pagination;
  const colCount = canDecide ? 7 : 6;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{canDecide ? "Issue Approvals" : "My Issue Requests"}</h1>
          <p className="page-subtitle">
            {canDecide
              ? "Material issued against equipment. Approving deducts warehouse stock."
              : "Requests you raised for your warehouse. Stock is deducted only after approval."}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-outline" onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>
            <MdRefresh size={16} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          {canCreate && (
            <button type="button" className="btn-primary" onClick={() => setShowNewRequest(true)}>
              <MdAdd size={18} /> New request
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-lg p-3 text-sm ${
            noticeTone === "orange" ? "bg-orange-50 text-orange-800" : "bg-green-50 text-green-700"
          }`}
        >
          {notice}
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div className="flex flex-wrap gap-2">
            {STATUS_TABS.map((t) => (
              <button
                key={t.label}
                type="button"
                className={`chip ${status === t.value ? "chip-active" : ""}`}
                onClick={() => setStatus(t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="sm:w-64">
              <SearchableSelect
                options={equipmentOptions}
                value={equipmentFilter}
                onChange={setEquipmentFilter}
                placeholder="All equipment"
                searchPlaceholder="Search equipment…"
              />
            </div>
            {canDecide && (
              <div className="sm:w-52">
                <SearchableSelect
                  options={warehouseOptions}
                  value={warehouseFilter}
                  onChange={setWarehouseFilter}
                  placeholder="All warehouses"
                  searchPlaceholder="Search warehouses…"
                />
              </div>
            )}
            <select className="input w-20 py-1.5" value={limit} onChange={(e) => setLimit(Number(e.target.value))} title="Rows per page">
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>

        {error ? (
          <div className="card-body">
            <ErrorBox>{error}</ErrorBox>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th className="w-8" />
                  <th>Raised</th>
                  <th>Equipment</th>
                  <th>Materials</th>
                  <th>Issued to</th>
                  <th>Status</th>
                  {canDecide && <th className="text-right">Decision</th>}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={colCount} className="py-10 text-center">
                      <Spinner />
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="py-10 text-center text-ink-500">
                      {status === "Pending" ? "Nothing waiting for approval." : "No requests found."}
                    </td>
                  </tr>
                ) : (
                  rows.flatMap((r) => {
                    const open = expanded.has(r.id);
                    const video = toFileUrl(r.proof_video);
                    const main = (
                      <tr key={r.id} className={highlightId === r.id ? "bg-brand-50" : ""}>
                        <td>
                          <button type="button" className="icon-btn h-7 w-7" onClick={() => toggle(r.id)} aria-label={open ? "Collapse" : "Expand"}>
                            {open ? <MdExpandLess size={20} /> : <MdExpandMore size={20} />}
                          </button>
                        </td>
                        <td className="whitespace-nowrap">
                          <div>{formatDateTime(r.issuedAt)}</div>
                          <div className="text-xs text-ink-500">
                            {r.issuedByName || "—"}
                            {canDecide && warehouseName(r.warehouseId) ? ` · ${warehouseName(r.warehouseId)}` : ""}
                          </div>
                        </td>
                        <td>
                          <div className="font-semibold">{r.equipmentName || "—"}</div>
                          <div className="text-xs text-ink-500">
                            {r.equipmentNumber}
                            {r.contractorName ? ` · ${r.contractorName}` : ""}
                          </div>
                        </td>
                        <td>
                          <button type="button" className="text-left hover:underline" onClick={() => toggle(r.id)}>
                            {materialSummary(r.rawMaterialIssued)}
                          </button>
                        </td>
                        <td>
                          <div>{r.issuedToName || "—"}</div>
                          {r.department && <div className="text-xs text-ink-500">{r.department}</div>}
                        </td>
                        <td>
                          <StatusBadge status={r.status} />
                          {r.status !== "Pending" && (
                            <div className="mt-1 text-xs text-ink-500">
                              {r.updatedByName || "—"} · {formatDateTime(r.updatedAt)}
                            </div>
                          )}
                        </td>
                        {canDecide && (
                          <td className="whitespace-nowrap text-right">
                            {r.status === "Pending" ? (
                              <div className="inline-flex gap-2">
                                <button
                                  type="button"
                                  className="btn-sm btn btn-approve"
                                  onClick={() => {
                                    setDecisionError("");
                                    setDecision({ kind: "approve", request: r });
                                  }}
                                >
                                  <MdCheck size={16} /> Approve
                                </button>
                                <button
                                  type="button"
                                  className="btn-sm btn btn-decline"
                                  onClick={() => {
                                    setDecisionError("");
                                    setDecision({ kind: "reject", request: r });
                                  }}
                                >
                                  <MdClose size={16} /> Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-ink-400">Final</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                    if (!open) return [main];
                    return [
                      main,
                      <tr key={`${r.id}-detail`} className="hover:!bg-transparent">
                        <td />
                        <td colSpan={colCount - 1} className="bg-ink-50">
                          <div className="grid gap-4 py-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
                            <div className="table-wrap">
                              <LinesTable lines={r.rawMaterialIssued} />
                            </div>
                            <div className="space-y-3 text-sm">
                              <div>
                                <div className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                                  {r.status === "Reject" ? "Rejection reason" : "Remarks"}
                                </div>
                                <div className={r.status === "Reject" ? "font-medium text-red-700" : ""}>
                                  {r.remarks || "—"}
                                </div>
                              </div>
                              <div>
                                <div className="text-xs font-semibold uppercase tracking-wider text-ink-500">Handover video</div>
                                {video ? (
                                  <a href={video} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                                    <MdPlayCircleOutline size={18} /> Play video
                                  </a>
                                ) : (
                                  <span className="text-ink-400">None</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>,
                    ];
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        <PaginationFooter
          page={page}
          limit={limit}
          total={total}
          totalPages={totalPages}
          loading={loading}
          onPageChange={setPage}
        />
      </div>

      {showNewRequest && (
        <NewIssueRequestModal onClose={() => setShowNewRequest(false)} onCreated={handleCreated} />
      )}

      {decision && (
        <DecisionModal
          kind={decision.kind}
          request={decision.request}
          busy={deciding}
          error={decisionError}
          onCancel={() => setDecision(null)}
          onConfirm={handleDecision}
        />
      )}
    </div>
  );
};

export default IssueRequests;
