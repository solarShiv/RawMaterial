import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MdAdd,
  MdClose,
  MdDeleteOutline,
  MdInventory2,
  MdPrecisionManufacturing,
  MdVideocam,
  MdWarningAmber,
  MdCheckCircle,
  MdRefresh,
} from "react-icons/md";
import Api from "../../auth/Api";
import { useUser } from "../../Context/UserContext";
import SearchableSelect from "../../components/dropdown/SearchableSelect";
import CameraCapture, { canUseLiveCamera } from "../../components/camera/CameraCapture";
import { compressVideo, MAX_VIDEO_BYTES } from "../../utils/compressVideo";
import { getUserWarehouseId } from "../../utils/warehouse";
import { createIssueRequest, listEquipment, listIssueRequests, uploadFile } from "./contractorApi";
import { formatQty, isTokenExpired } from "./helpers";
import { ErrorBox } from "./shared";

let lineSeq = 0;
const newLine = () => ({ key: ++lineSeq, rawMaterialId: "", quantity: "" });

const formatSize = (b) =>
  b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(2)} MB` : `${(b / 1024).toFixed(0)} KB`;

// Warehouse list may repeat an item; merge by id and sum the stock
const normaliseMaterials = (payload) => {
  const list = Array.isArray(payload) ? payload : payload?.data;
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach((x) => {
    const id = x.id ?? x._id;
    if (id == null || !x.name) return;
    const stock = Number(x.stock) || 0;
    const existing = map.get(id);
    if (existing) existing.stock += stock;
    else map.set(id, { id, name: x.name, unit: x.unit || "", stock });
  });
  return [...map.values()];
};

// One numbered section of the form
const Section = ({ step, title, subtitle, action, children }) => (
  <section className="border-b border-ink-200 px-4 py-5 last:border-b-0 sm:px-6">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="step-badge">{step}</span>
        <div>
          <h3 className="text-sm font-semibold text-ink-950">{title}</h3>
          {subtitle && <p className="text-xs text-ink-500">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
    {children}
  </section>
);

const FieldError = ({ children }) => (children ? <p className="error-text">{children}</p> : null);

// "New request" pop-up on the Equipment Issue Requests page (Store only).
// onCreated(record, message) runs after a successful create; onClose() dismisses it.
// Every field is required.
const NewIssueRequestModal = ({ onClose, onCreated }) => {
  const { logout } = useUser();
  const handleAuthExpired = useCallback(() => logout(), [logout]);
  const hasWarehouse = !!getUserWarehouseId();

  const [equipment, setEquipment] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [pendingByMaterial, setPendingByMaterial] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [equipmentId, setEquipmentId] = useState("");
  const [lines, setLines] = useState([newLine()]);
  const [issuedToName, setIssuedToName] = useState("");
  const [department, setDepartment] = useState("");
  const [remarks, setRemarks] = useState("");

  const [videoFile, setVideoFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState(null);
  const [videoCompressing, setVideoCompressing] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoJobRef = useRef(0);
  const videoFallbackRef = useRef(null);

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [eqRes, matRes, pendingRes] = await Promise.all([
          listEquipment({ limit: 100 }),
          Api.get("/store-keeper/getWarehouseRawMaterialList"),
          // A Pending request reserves nothing, so show what is already waiting per material
          listIssueRequests({ status: "Pending", limit: 100 }).catch(() => ({ data: [] })),
        ]);
        if (cancelled) return;
        setEquipment(eqRes.data || []);
        setMaterials(normaliseMaterials(matRes.data));
        const pending = {};
        (pendingRes.data || []).forEach((r) =>
          (r.rawMaterialIssued || []).forEach((l) => {
            pending[l.rawMaterialId] = (pending[l.rawMaterialId] || 0) + (Number(l.quantity) || 0);
          })
        );
        setPendingByMaterial(pending);
      } catch (err) {
        if (cancelled) return;
        if (isTokenExpired(err)) return handleAuthExpired();
        const msg = err?.response?.data?.message || err.message || "Failed to load equipment and materials";
        alert(msg);
        setLoadError(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [handleAuthExpired]);

  useEffect(() => {
    if (!videoFile) {
      setVideoPreview(null);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  // Lock page scroll behind the dialog
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const equipmentOptions = useMemo(
    () =>
      equipment.map((e) => ({
        id: e.id,
        name: `${e.name} · ${e.equipment_number}`,
        hint: e.contractorName || undefined,
      })),
    [equipment]
  );
  const materialById = useMemo(() => new Map(materials.map((m) => [String(m.id), m])), [materials]);
  const selectedEquipment = equipment.find((e) => String(e.id) === String(equipmentId));
  const filledLines = lines.filter((l) => l.rawMaterialId);

  // Each material may appear on one line only (the server would merge duplicates anyway)
  const optionsForLine = (line) => {
    const taken = new Set(lines.filter((l) => l.key !== line.key && l.rawMaterialId).map((l) => String(l.rawMaterialId)));
    return materials
      .filter((m) => !taken.has(String(m.id)))
      .map((m) => ({ id: m.id, name: m.name, hint: `${formatQty(m.stock)} ${m.unit}`.trim() }));
  };

  const clearError = (key) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  const updateLine = (key, patch) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setErrors((e) => ({ ...e, [`line-${key}`]: undefined, lines: undefined }));
  };
  const removeLine = (key) => setLines((ls) => (ls.length === 1 ? [newLine()] : ls.filter((l) => l.key !== key)));

  // ---- Handover video ----
  const processVideo = async (selected) => {
    if (!selected) return;
    if (!selected.type.startsWith("video/")) {
      setErrors((e) => ({ ...e, video: "Please record a video" }));
      return;
    }
    const jobId = ++videoJobRef.current;
    clearError("video");
    setVideoFile(null);
    if (selected.size <= MAX_VIDEO_BYTES) {
      setVideoFile(selected);
      return;
    }
    setVideoCompressing(true);
    setVideoProgress(0);
    try {
      const compressed = await compressVideo(selected, {
        onProgress: (p) => jobId === videoJobRef.current && setVideoProgress(p),
      });
      if (jobId === videoJobRef.current) setVideoFile(compressed);
    } catch (err) {
      if (jobId === videoJobRef.current) {
        const msg = err.message || "Video compression failed";
        alert(msg);
        setErrors((e) => ({ ...e, video: msg }));
      }
    } finally {
      if (jobId === videoJobRef.current) setVideoCompressing(false);
    }
  };
  const openCamera = () => {
    if (canUseLiveCamera()) setCameraOpen(true);
    else videoFallbackRef.current?.click();
  };
  const removeVideo = () => {
    videoJobRef.current++;
    setVideoFile(null);
    setVideoCompressing(false);
    setVideoProgress(0);
  };

  // ---- Submit ----
  const validate = () => {
    const e = {};
    if (!equipmentId) e.equipment = "Please select the equipment.";
    lines.forEach((l) => {
      if (!l.rawMaterialId) e[`line-${l.key}`] = "Select a material.";
      else if (!(Number(l.quantity) > 0)) e[`line-${l.key}`] = "Enter a quantity above zero.";
    });
    if (!issuedToName.trim()) e.issuedToName = "Enter who is collecting the material.";
    if (!department.trim()) e.department = "Enter the department.";
    if (!remarks.trim()) e.remarks = "Enter remarks for the approver.";
    if (videoCompressing) e.video = "Please wait, the video is still compressing.";
    else if (!videoFile) e.video = "Please record the handover video.";
    return e;
  };

  const handleSubmit = async (ev) => {
    ev.preventDefault();
    setFormError("");
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) {
      alert(Object.values(v).find(Boolean));
      return;
    }

    setSubmitting(true);
    try {
      const proofVideo = await uploadFile(videoFile);
      const body = await createIssueRequest({
        equipmentId,
        lines: filledLines,
        issuedToName,
        department,
        remarks,
        proofVideo,
      });
      onCreated(
        body?.data,
        `Request raised for ${selectedEquipment?.name || "equipment"} — waiting for approval.`
      );
    } catch (err) {
      if (isTokenExpired(err)) return handleAuthExpired();
      // 409 = not enough stock right now; 400 = e.g. no warehouse assigned
      alert(err.message);
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const busy = submitting || loading;

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-ink-950/60 backdrop-blur-[2px] sm:items-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-3xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center gap-3 bg-ink-950 px-4 py-4 text-white sm:px-6">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-400 text-ink-950">
            <MdPrecisionManufacturing size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold text-white sm:text-lg">New Issue Request</h2>
            <p className="truncate text-xs text-ink-300">
              Stock is deducted only after Purchase or Admin approves it.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <MdClose size={22} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-ink-500">
              <div className="h-10 w-10 rounded-full border-4 border-ink-200 border-t-brand-400 animate-spin" />
              Loading equipment and stock…
            </div>
          ) : (
            <>
              {(!hasWarehouse || loadError) && (
                <div className="space-y-2 px-4 pt-4 sm:px-6">
                  {!hasWarehouse && (
                    <ErrorBox>No warehouse is assigned to your login, so requests will be refused. Please contact the admin.</ErrorBox>
                  )}
                  {loadError && <ErrorBox>{loadError}</ErrorBox>}
                </div>
              )}

              {/* 1. Equipment */}
              <Section step="1" title="Equipment" subtitle="Which equipment is this material going to?">
                <label className="label label-required">Equipment</label>
                <SearchableSelect
                  options={equipmentOptions}
                  value={equipmentId}
                  onChange={(id) => {
                    setEquipmentId(id);
                    clearError("equipment");
                  }}
                  invalid={!!errors.equipment}
                  disabled={submitting}
                  placeholder="Select equipment"
                  searchPlaceholder="Search name or number…"
                />
                <FieldError>{errors.equipment}</FieldError>

                {selectedEquipment && (
                  <dl className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-ink-200 bg-ink-50 p-3 text-sm sm:grid-cols-3">
                    {[
                      ["Contractor", selectedEquipment.contractorName],
                      ["Location", selectedEquipment.usage_location],
                      ["Local in-charge", selectedEquipment.local_in_charge],
                    ].map(([k, val]) => (
                      <div key={k} className="min-w-0">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">{k}</dt>
                        <dd className="truncate font-medium text-ink-950">{val || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Section>

              {/* 2. Materials */}
              <Section
                step="2"
                title="Materials"
                subtitle="Stock shown is for your warehouse."
                action={
                  <span className="badge-gray">
                    {filledLines.length} item{filledLines.length === 1 ? "" : "s"}
                  </span>
                }
              >
                {/* Column labels (tablet and up) */}
                <div className="mb-2 hidden grid-cols-[minmax(0,1fr)_10rem_2.25rem] gap-3 px-3 sm:grid">
                  <span className="label label-required mb-0">Material</span>
                  <span className="label label-required mb-0">Quantity</span>
                  <span />
                </div>

                <div className="space-y-2">
                  {lines.map((line, idx) => {
                    const m = materialById.get(String(line.rawMaterialId));
                    const qty = Number(line.quantity) || 0;
                    const pending = m ? pendingByMaterial[m.id] || 0 : 0;
                    const overStock = m && qty > m.stock;
                    const overFree = m && !overStock && qty > m.stock - pending;
                    const err = errors[`line-${line.key}`];
                    return (
                      <div
                        key={line.key}
                        className={`rounded-xl border p-3 transition ${err ? "border-red-300 bg-red-50/40" : "border-ink-200 bg-white"}`}
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_2.25rem] sm:items-start">
                          <div className="min-w-0">
                            <label className="label label-required sm:hidden">Material {idx + 1}</label>
                            <SearchableSelect
                              options={optionsForLine(line)}
                              value={line.rawMaterialId}
                              onChange={(id) => updateLine(line.key, { rawMaterialId: id })}
                              invalid={!!err && !line.rawMaterialId}
                              disabled={submitting}
                              placeholder="Select material"
                              searchPlaceholder="Search materials…"
                            />
                          </div>
                          <div className="flex gap-2 sm:block">
                            <div className="flex-1">
                              <label className="label label-required sm:hidden">Quantity</label>
                              <div className="relative">
                                <input
                                  className={`input pr-12 tabular-nums ${err && line.rawMaterialId ? "input-error" : ""}`}
                                  inputMode="decimal"
                                  placeholder="0"
                                  value={line.quantity}
                                  disabled={submitting}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    if (v === "" || /^\d*\.?\d*$/.test(v)) updateLine(line.key, { quantity: v });
                                  }}
                                />
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-500">
                                  {m?.unit || ""}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="icon-btn mt-7 shrink-0 hover:!bg-red-50 hover:!text-red-600 sm:mt-0"
                              title="Remove material"
                              aria-label="Remove material"
                              onClick={() => removeLine(line.key)}
                              disabled={submitting}
                            >
                              <MdDeleteOutline size={20} />
                            </button>
                          </div>
                        </div>

                        {m && (
                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-500">
                            <span className="inline-flex items-center gap-1">
                              <MdInventory2 /> In stock: <b className="text-ink-800">{formatQty(m.stock)} {m.unit}</b>
                            </span>
                            {pending > 0 && (
                              <span>
                                Pending in other requests: <b className="text-ink-800">{formatQty(pending)} {m.unit}</b>
                              </span>
                            )}
                          </div>
                        )}
                        <FieldError>{err}</FieldError>
                        {overStock && (
                          <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-600">
                            <MdWarningAmber className="shrink-0" /> More than the {formatQty(m.stock)} {m.unit} in stock — this will be refused.
                          </p>
                        )}
                        {overFree && (
                          <p className="mt-1 flex items-center gap-1 text-xs font-medium text-orange-700">
                            <MdWarningAmber className="shrink-0" /> Other pending requests already claim some of this stock; approval may fail.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-ink-300 py-2.5 text-sm font-semibold text-ink-700 transition hover:border-brand-400 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => setLines((ls) => [...ls, newLine()])}
                  disabled={submitting || lines.length >= materials.length}
                >
                  <MdAdd size={18} /> Add another material
                </button>
              </Section>

              {/* 3. Handover details */}
              <Section step="3" title="Handover details" subtitle="Who is collecting it and why.">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="iss-to" className="label label-required">Issued to</label>
                    <input
                      id="iss-to"
                      className={`input ${errors.issuedToName ? "input-error" : ""}`}
                      value={issuedToName}
                      onChange={(e) => {
                        setIssuedToName(e.target.value);
                        clearError("issuedToName");
                      }}
                      placeholder="Person collecting it"
                      disabled={submitting}
                    />
                    <FieldError>{errors.issuedToName}</FieldError>
                  </div>
                  <div>
                    <label htmlFor="iss-dept" className="label label-required">Department</label>
                    <input
                      id="iss-dept"
                      className={`input ${errors.department ? "input-error" : ""}`}
                      value={department}
                      onChange={(e) => {
                        setDepartment(e.target.value);
                        clearError("department");
                      }}
                      placeholder="e.g. Civil"
                      disabled={submitting}
                    />
                    <FieldError>{errors.department}</FieldError>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="iss-remarks" className="label label-required">Remarks</label>
                    <textarea
                      id="iss-remarks"
                      rows={3}
                      className={`input ${errors.remarks ? "input-error" : ""}`}
                      value={remarks}
                      onChange={(e) => {
                        setRemarks(e.target.value);
                        clearError("remarks");
                      }}
                      placeholder="Reason or note for the approver"
                      disabled={submitting}
                    />
                    <FieldError>{errors.remarks}</FieldError>
                  </div>
                </div>
              </Section>

              {/* 4. Handover video */}
              <Section step="4" title="Handover video" subtitle="Record the material being handed over. Kept under 5 MB.">
                <label className="label label-required">Video</label>
                <CameraCapture
                  open={cameraOpen}
                  mode="video"
                  maxBytes={MAX_VIDEO_BYTES}
                  maxSeconds={60}
                  onCapture={(f) => {
                    setCameraOpen(false);
                    processVideo(f);
                  }}
                  onClose={() => setCameraOpen(false)}
                />
                <input
                  ref={videoFallbackRef}
                  type="file"
                  accept="video/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    processVideo(f);
                  }}
                />

                {videoCompressing ? (
                  <div className="rounded-xl border border-brand-300 bg-brand-50 p-4">
                    <div className="flex items-center justify-between gap-3 text-sm font-medium text-ink-800">
                      <span className="flex items-center gap-2">
                        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                        Compressing video…
                      </span>
                      <span className="tabular-nums">{videoProgress}%</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-200">
                      <div className="h-full rounded-full bg-brand-500 transition-[width] duration-300" style={{ width: `${videoProgress}%` }} />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <p className="text-xs text-ink-500">Keep this window open.</p>
                      <button type="button" className="btn-ghost btn-sm" onClick={removeVideo}>Cancel</button>
                    </div>
                  </div>
                ) : videoFile ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-green-300 bg-green-50 p-3 sm:flex-row sm:items-center">
                    {videoPreview && (
                      <video
                        src={videoPreview}
                        controls
                        playsInline
                        className="aspect-video w-full rounded-lg bg-ink-950 object-cover sm:w-40"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-green-700">
                        <MdCheckCircle /> Video ready
                      </div>
                      <div className="text-xs text-ink-500">{formatSize(videoFile.size)}</div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:flex">
                      <button type="button" className="btn-outline btn-sm" onClick={openCamera} disabled={submitting}>
                        <MdRefresh size={16} /> Retake
                      </button>
                      <button
                        type="button"
                        className="btn-sm btn border border-red-300 bg-white text-red-600 hover:bg-red-50"
                        onClick={removeVideo}
                        disabled={submitting}
                      >
                        <MdDeleteOutline size={16} /> Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={openCamera}
                    disabled={submitting}
                    className={`flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
                      errors.video
                        ? "border-red-400 bg-red-50 hover:bg-red-100"
                        : "border-ink-300 bg-ink-50 hover:border-brand-400 hover:bg-brand-50"
                    }`}
                  >
                    <span className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-sm">
                      <MdVideocam className={errors.video ? "text-red-500" : "text-ink-700"} size={26} />
                    </span>
                    <span className="text-sm font-semibold text-ink-950">Tap to record video</span>
                    <span className="mt-0.5 text-xs text-ink-500">Opens the camera · up to 60 seconds</span>
                  </button>
                )}
                <FieldError>{errors.video}</FieldError>
              </Section>

              {formError && (
                <div className="px-4 pb-5 sm:px-6">
                  <ErrorBox>{formError}</ErrorBox>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-ink-200 bg-ink-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="hidden text-xs text-ink-500 sm:block">
            <span className="font-semibold text-red-500">*</span> All fields are required
          </p>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" className="btn-outline" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={busy || videoCompressing}>
              {submitting ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-950/30 border-t-ink-950" />
                  Submitting…
                </>
              ) : (
                "Submit for approval"
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

export default NewIssueRequestModal;
