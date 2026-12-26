import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import Api from "../../auth/Api";
import { toFileUrl } from "../Contractor/helpers";
import { formatInr, formatInrShort, isAmountKind } from "./amount";
import {
  EMPTY_INVOICE,
  isEmptyInvoice,
  joinQuantities,
  readInvoiceRows,
  splitNumbers,
  splitQuantities,
  writeInvoiceRows,
} from "./invoices";
import { readEWayBillNo } from "./eWayBillPdf";
import { readOutOfCharge } from "./outOfChargePdf";

// PO import details API (frontend guide, Dec 19 2026):
// 1. POST /common/uploadFile (multipart, field "file") -> data.fileUrl
// 2. POST /v2/purchase/purchase-orders/import-details (JSON) with each fileUrl in its *_doc field.
// A PO can have several records, one per bill of entry; boe_no is unique across all records.
const UPLOAD_URL = "/common/uploadFile";
const SAVE_URL = "/v2/purchase/purchase-orders/import-details";

const MAX_FILE_MB = 10;
const MAX_CONTAINERS = 100;
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp";
// Uploading this document (PDF) also fills the form fields from it
const AUTO_FILL_DOC = "out_of_charge_copy_doc";
// Uploading this document fills the E-Way Bill No from it
const E_WAY_BILL_DOC = "e_way_bill_doc";
const REQUIRED_FIELDS = new Set(["boe_no"]);

// Document fields, grouped as in the API guide. Names are spelled exactly as the API expects.
// The commercial invoice file is not here: each invoice has its own, kept in its row (invoices state).
const DOC_SECTIONS = [
  {
    title: "Shipping",
    hasInvoices: true, // starts with one Commercial Invoice box per invoice
    docs: [
      ["country_origin_doc", "Country of Origin"],
      ["packeging_list_doc", "Packing List"],
      ["house_bill_of_loading", "House Bill of Lading"],
      ["malter_bill_of_loading", "Master Bill of Lading"],
    ],
  },
  {
    title: "HSS (third party)",
    thirdPartyOnly: true, // shown only for a Third Party Import
    docs: [
      ["hss_aggrement_doc", "HSS Agreement"],
      ["hss_invoice_doc", "HSS Invoice"],
      ["hss_insurance_doc", "HSS Insurance"],
      ["hss_sales_letter", "HSS Sales Letter"],
      ["hss_purchase_letter", "HSS Purchase Letter"],
    ],
  },
  {
    title: "MOOWR",
    docs: [
      ["space_cert_doc", "Space Certificate"],
      ["authority_letter_doc", "Authority Letter"],
      ["re_letter_doc", "RE Letter"],
    ],
  },
  {
    title: "Clearance and transport",
    docs: [
      ["transit_insurance_doc", "Transit Insurance"],
      ["out_of_charge_copy_doc", "Out of Charge Copy"],
      ["e_gate_pass_doc", "E-Gate Pass"],
      ["custome_permission_doc", "Customs Permission"],
      ["e_way_bill_doc", "E-Way Bill"],
      ["lr_copy_doc", "LR Copy"],
      ["lr_receiving_copy_doc", "LR Receiving Copy"],
    ],
  },
];
const DOC_KEYS = DOC_SECTIONS.flatMap((s) => s.docs.map(([key]) => key));
const THIRD_PARTY_DOC_KEYS = DOC_SECTIONS.filter((s) => s.thirdPartyOnly).flatMap((s) => s.docs.map(([key]) => key));
// HSS documents used only for a Multi HSS (hidden for a Single HSS)
const MULTI_HSS_DOC_KEYS = ["hss_sales_letter", "hss_purchase_letter"];

// Import type picked on the form. It decides whether the HSS (third party) documents apply.
const IMPORT_TYPES = [
  ["DIRECT", "Direct Import", "Goods imported directly by us"],
  ["THIRD_PARTY", "Third Party Import", "Imported through a third party (HSS); needs the HSS documents"],
];

// HSS type, picked only for a Third Party Import (shown on the form; not sent to the API)
const HSS_TYPES = [
  ["SINGLE", "Single HSS"],
  ["MULTI", "Multi HSS"],
];

// Data fields: [key, label, kind]. kind: text | date (ISO yyyy-mm-dd) | int | decimal | money
const FIELD_SECTIONS = [
  {
    title: "Bill of entry",
    fields: [
      ["boe_no", "BOE No (Bill of Entry)", "text"],
      ["boe_date", "BOE Date", "date"],
    ],
  },
  {
    title: "Commercial invoice",
    hasInvoices: true, // one card per invoice (INVOICE_FIELDS and description) instead of plain fields
    fields: [],
  },
  {
    title: "Bills of lading",
    fields: [
      ["hbl_no", "HBL No (House Bill of Lading)", "text"],
      ["hbl_date", "HBL Date", "date"],
      ["mbl_no", "MBL No (Master Bill of Lading)", "text"],
      ["mbl_date", "MBL Date", "date"],
    ],
  },
  {
    title: "Duties",
    fields: [
      ["ass_value", "Assessable Value", "money"], // an amount, but the API keeps it as a string
      ["bcd_amount", "BCD Amount", "decimal"],
      ["gst_amount", "GST Amount", "decimal"],
      ["sws_amount", "SWS Amount", "decimal"],
      ["e_way_bill", "E-Way Bill No", "text"],
    ],
  },
];
const FIELDS = FIELD_SECTIONS.flatMap((s) => s.fields);
const FIELD_LABELS = Object.fromEntries(FIELDS.map(([key, label]) => [key, label]));
// Boxes of one invoice card: [row key, label]
const INVOICE_FIELDS = [
  ["no", "Commercial Invoice No"],
  ["date", "Commercial Invoice Date"],
  ["quantity", "Quantity"],
  ["unit", "Unit"],
];
// API fields the invoice rows are saved in (see invoices.js)
const INVOICE_KEYS = [
  "commercial_invoice_no",
  "commercial_invoice_date",
  "quantity",
  "unit",
  "commercial_invoice_doc",
  "commodity_discription",
];
const FIELD_KEYS = new Set([...FIELDS.map(([key]) => key), ...INVOICE_KEYS]);
const EMPTY_VALUES = Object.fromEntries(FIELDS.map(([key]) => [key, ""]));

// Invoice rows on the form have an id, so a file that finishes uploading goes to its own row
let lastRowId = 0;
const withRowId = (row) => ({ ...EMPTY_INVOICE, ...row, id: ++lastRowId });

const apiMessage = (error, fallback) => error?.response?.data?.message || fallback;

// Unsaved form data is kept as a draft in this browser (localStorage), one per PO and record
// ("new" for a bill of entry not saved yet), so leaving the page or tab does not lose it.
// It is never sent to the server; Save does that. Drafts older than DRAFT_MAX_AGE_DAYS are dropped.
const DRAFT_MAX_AGE_DAYS = 14;
const draftKey = (poId, recordId) => `import-details-draft:${poId}:${recordId ?? "new"}`;
// Comparable text of what the user entered (stable order, so equal forms give equal text)
const formSnapshot = (values, docs, containers, invoices) =>
  JSON.stringify([
    FIELDS.map(([key]) => values?.[key] ?? ""),
    DOC_KEYS.map((key) => docs?.[key] || null),
    (containers || []).map((c) => [c?.container_no ?? "", c?.seal_no ?? ""]),
    writeInvoiceRows(invoices),
  ]);
const readDraft = (key) => {
  try {
    const draft = JSON.parse(localStorage.getItem(key) || "null");
    if (!draft) return null;
    if (Date.now() - Number(draft.savedAt || 0) > DRAFT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000) {
      localStorage.removeItem(key);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
};

// Saved record (API shape) -> form state
const recordToForm = (record) => ({
  values: Object.fromEntries(
    FIELDS.map(([key, , kind]) => {
      const v = record?.[key];
      if (v === null || v === undefined) return [key, ""];
      // Dates may come back as full ISO date-times; the date input needs yyyy-mm-dd
      return [key, kind === "date" ? String(v).slice(0, 10) : String(v)];
    }),
  ),
  invoices: readInvoiceRows(record).map(withRowId),
  docs: Object.fromEntries(DOC_KEYS.filter((k) => record?.[k]).map((k) => [k, record[k]])),
  containers: Array.isArray(record?.container_details)
    ? record.container_details.map((c) => ({
        container_no: String(c?.container_no ?? ""),
        seal_no: String(c?.seal_no ?? ""),
      }))
    : [],
});

// Form state -> every API field. Empty values are null (that clears a field on update).
const formToApi = ({ values, docs, containers, invoices }) => {
  const out = writeInvoiceRows(invoices);
  FIELDS.forEach(([key, , kind]) => {
    const v = String(values[key] ?? "").trim();
    if (v === "") out[key] = null;
    else if (kind === "int") out[key] = parseInt(v, 10);
    else if (kind === "decimal") out[key] = Math.round(parseFloat(v) * 100) / 100;
    else out[key] = v; // text, money (sent as a plain number string) and dates already as ISO yyyy-mm-dd
  });
  DOC_KEYS.forEach((key) => {
    out[key] = docs[key] || null; // the fileUrl path from the upload API, never a file
  });
  out.container_details = containers.map((r) => ({
    container_no: String(r.container_no).trim(),
    seal_no: String(r.seal_no).trim(),
  }));
  return out;
};

// Insert: a field left out is not saved, so empty fields are not sent
const buildCreateBody = (poId, form) => {
  const body = { purchase_order_id: poId };
  Object.entries(formToApi(form)).forEach(([key, value]) => {
    if (key === "container_details" ? value.length : value !== null) body[key] = value;
  });
  return body;
};

// Update: only the fields that differ from the saved record. A field left out is kept as saved;
// null clears it; container_details is replaced as a whole, so it is sent whole when it changed.
const buildUpdateBody = (savedRecord, form) => {
  const saved = formToApi(recordToForm(savedRecord));
  const current = formToApi(form);
  const body = {};
  Object.keys(current).forEach((key) => {
    if (JSON.stringify(current[key]) !== JSON.stringify(saved[key])) body[key] = current[key];
  });
  return body;
};

const sameId = (a, b) => a != null && b != null && String(a) === String(b);

// ---------- Document slot: uploads the file as soon as it is picked ----------
const DocSlot = ({ label, path, uploading, error, disabled, onPick, onRemove }) => {
  const inputRef = useRef(null);
  const url = toFileUrl(path);
  return (
    <div
      className={`rounded-lg border p-3 ${
        error ? "border-red-300 bg-red-50" : path ? "border-green-200 bg-green-50/40" : "border-ink-200 bg-white"
      }`}
    >
      <p className="text-sm font-semibold text-ink-900">{label}</p>

      {uploading ? (
        <p className="mt-2 flex items-center gap-2 text-xs text-ink-600">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading…
        </p>
      ) : path ? (
        <div className="mt-2 flex items-center gap-2 rounded-md bg-green-50 px-2 py-1.5 text-xs">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-green-600" />
          <a
            href={url || undefined}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 flex-1 truncate font-medium text-green-800 hover:underline"
            title={path}
          >
            Uploaded · view <ExternalLink className="inline h-3 w-3" />
          </a>
          {!disabled && (
            <button
              type="button"
              onClick={onRemove}
              className="rounded p-0.5 text-ink-500 hover:bg-ink-200 hover:text-ink-900"
              aria-label={`Remove ${label}`}
              title="Remove"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : (
        <p className="mt-2 text-xs text-ink-400">No file</p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
      {!disabled && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className={`${path ? "btn-outline" : "btn-primary"} mt-2 w-full py-1.5 text-xs`}
        >
          <Upload className="h-3.5 w-3.5" /> {path ? "Replace" : "Upload"}
        </button>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
};

// ---------- One commercial invoice: its number, date, quantity, unit and description (its file is under Documents) ----------
const InvoiceCard = ({ index, row, many, hasError, onChange, onNumber, onRemove }) => {
  const name = many ? `Invoice ${row.no.trim() || index + 1}` : "Commercial Invoice";
  const pairs = splitQuantities(row); // one quantity and unit per item
  const setPair = (i, patch) => onChange(joinQuantities(pairs.map((p, j) => (j === i ? { ...p, ...patch } : p))));
  const pairInput = (key, label, i) => (
    <input
      id={`invoice_${key}_${index}${i ? `_${i}` : ""}`}
      type="text"
      inputMode={key === "quantity" ? "numeric" : undefined}
      placeholder={key === "quantity" ? "0" : "Unit"}
      aria-label={pairs.length > 1 ? `${label} ${i + 1}` : undefined}
      value={pairs[i][key]}
      onChange={(e) => {
        const { value } = e.target;
        if (key !== "quantity" || /^\d*$/.test(value)) setPair(i, { [key]: value });
      }}
      className="input min-w-0"
    />
  );
  return (
    <div className={`rounded-lg border p-3 ${hasError ? "border-red-300 bg-red-50" : "border-ink-200 bg-white"}`}>
      {many && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="min-w-0 break-all text-sm font-bold text-ink-950">
            {index + 1}. {name}
          </p>
          <button
            type="button"
            onClick={onRemove}
            className="shrink-0 rounded p-1 text-ink-500 hover:bg-ink-200 hover:text-ink-900"
            aria-label={`Remove ${name}`}
            title="Remove this invoice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {INVOICE_FIELDS.filter(([key]) => pairs.length < 2 || !(key === "quantity" || key === "unit")).map(([key, label]) => (
          <div key={key}>
            <label className="label" htmlFor={`invoice_${key}_${index}`}>
              {label}
            </label>
            {key === "quantity" || key === "unit" ? (
              pairInput(key, label, 0)
            ) : (
              <input
                id={`invoice_${key}_${index}`}
                type={key === "date" ? "date" : "text"}
                value={row[key]}
                onChange={(e) => (key === "no" ? onNumber(e.target.value) : onChange({ [key]: e.target.value }))}
                className={`input ${key === "no" && hasError ? "border-red-400" : ""}`}
              />
            )}
          </div>
        ))}
        <div className="sm:col-span-2 lg:col-span-4">
          {pairs.length > 1 && (
            <>
              <p className="label">Quantity and Unit ({pairs.length})</p>
              <div className="mb-2 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                {pairs.map((_, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-6 shrink-0 text-right text-xs tabular-nums text-ink-500">{i + 1}.</span>
                    {pairInput("quantity", "Quantity", i)}
                    {pairInput("unit", "Unit", i)}
                    <button
                      type="button"
                      onClick={() => onChange(joinQuantities(pairs.filter((__, j) => j !== i)))}
                      className="shrink-0 rounded p-1 text-ink-500 hover:bg-ink-200 hover:text-ink-900"
                      aria-label={`Remove quantity ${i + 1}`}
                      title="Remove this quantity"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => onChange(joinQuantities([...pairs, { quantity: "", unit: "" }]))}
            className="inline-flex items-center gap-1 text-sm font-semibold text-ink-700 hover:text-ink-950"
          >
            <Plus className="h-4 w-4" /> Add another quantity
          </button>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <label className="label" htmlFor={`invoice_description_${index}`}>
            Commodity Description
          </label>
          <textarea
            id={`invoice_description_${index}`}
            value={row.description}
            onChange={(e) => onChange({ description: e.target.value })}
            rows={4}
            className="input resize-y"
          />
        </div>
      </div>
    </div>
  );
};

// ---------- Sidebar entry: pick an Import PO first ----------
const ImportPoPicker = () => {
  const navigate = useNavigate();
  const [poNumber, setPoNumber] = useState("");
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);

  const search = async (term = "") => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: "1", limit: "50", type: "IMPORT" });
      if (term.trim()) params.set("poNumber", term.trim());
      const res = await Api.get(`/purchase/purchase-orders/show?${params}`);
      const list = (res?.data?.data || []).map((po) => ({
        id: po.id,
        poNumber: po.poNumber,
        poDate: po.poDate,
        vendorName: po.vendorName,
        companyName: po.companyName,
        status: po.status,
        type: String(po.type ?? po.poType ?? "").toUpperCase(),
      }));
      // Keep only Import POs, in case the API ignores the type filter
      setPos(list.filter((po) => po.type === "IMPORT"));
    } catch (error) {
      console.error("Error fetching import POs:", error);
      setPos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    search();
  }, []);

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1100px] space-y-5">
        <div>
          <h1 className="text-lg font-bold text-ink-950 sm:text-xl">Import Details</h1>
          <p className="text-xs text-ink-500">Choose an Import purchase order to add its import details.</p>
        </div>

        <form
          className="card flex gap-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            search(poNumber);
          }}
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              value={poNumber}
              onChange={(e) => setPoNumber(e.target.value)}
              placeholder="Search by PO number"
              className="input pl-9"
            />
          </div>
          <button type="submit" className="btn-primary" disabled={loading}>
            Search
          </button>
        </form>

        <div className="card divide-y divide-ink-100">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading import POs…
            </div>
          ) : pos.length === 0 ? (
            <div className="py-12 text-center text-sm text-ink-500">No Import purchase orders found.</div>
          ) : (
            pos.map((po) => (
              <button
                key={po.id}
                type="button"
                onClick={() => navigate(`/import-details/${po.id}`, { state: { poNumber: po.poNumber } })}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-brand-50"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink-950">{po.poNumber || "N/A"}</p>
                  <p className="truncate text-xs text-ink-500">
                    {po.vendorName || "—"}
                    {po.companyName && <> · {po.companyName}</>}
                    {po.poDate && <> · {new Date(po.poDate).toLocaleDateString("en-IN")}</>}
                  </p>
                </div>
                {po.status && <span className="badge bg-ink-100 text-ink-700">{po.status}</span>}
                <ChevronRight className="h-4 w-4 shrink-0 text-ink-400" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ---------- Import details form for one PO ----------
const ImportDetailsForm = ({ poId }) => {
  const { state, pathname } = useLocation();
  const isEditRoute = /\/edit\/?$/.test(pathname);
  const navigate = useNavigate();
  const poNumber = state?.poNumber;

  const [values, setValues] = useState(EMPTY_VALUES);
  const valuesRef = useRef(values); // latest values, for the fill that runs after an upload
  valuesRef.current = values;
  const [invoices, setInvoices] = useState(() => [withRowId()]); // [{ id, no, date, quantity, unit, doc, description }], at least one
  const invoicesRef = useRef(invoices); // latest rows, like valuesRef
  invoicesRef.current = invoices;
  const [docs, setDocs] = useState({}); // doc key -> fileUrl path from the upload API
  const [uploading, setUploading] = useState({}); // doc key -> true while uploading
  const [docErrors, setDocErrors] = useState({});
  const [containers, setContainers] = useState([]); // [{ container_no, seal_no }]
  const containersRef = useRef(containers); // latest rows, like valuesRef
  containersRef.current = containers;
  const [containerCount, setContainerCount] = useState(""); // the "Number of containers" box (text so it can be cleared)
  const [importType, setImportType] = useState("DIRECT"); // "DIRECT" | "THIRD_PARTY"
  const isThirdParty = importType === "THIRD_PARTY";
  const [hssType, setHssType] = useState("SINGLE"); // "SINGLE" | "MULTI"; Third Party Import only
  // HSS documents count only for a Third Party Import
  // and the sales/purchase letters only for a Multi HSS
  const hiddenDocKeys = !isThirdParty ? THIRD_PARTY_DOC_KEYS : hssType === "SINGLE" ? MULTI_HSS_DOC_KEYS : [];
  const activeDocs = Object.fromEntries(Object.entries(docs).filter(([k]) => !hiddenDocKeys.includes(k)));
  const [fieldErrors, setFieldErrors] = useState({}); // field -> message (client or API)
  const [focusedAmount, setFocusedAmount] = useState(null); // amount box being typed in shows the plain number
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // blocks a double click before the saving state re-renders
  const [savedRecords, setSavedRecords] = useState([]); // full records saved on this page, newest first
  const [editingRecord, setEditingRecord] = useState(null); // record open for update (has id); null = new BOE
  const [notice, setNotice] = useState(""); // short success / info message
  // Draft: baseline is the form as loaded (empty or the saved record); anything different is kept as a draft
  const [baseline, setBaseline] = useState(() => formSnapshot(EMPTY_VALUES, {}, [], []));
  const [draftReady, setDraftReady] = useState(false); // false until a stored draft has been restored
  const isDirty = draftReady && formSnapshot(values, docs, containers, invoices) !== baseline;

  const anyUploading = Object.values(uploading).some(Boolean);

  const clearFieldError = (key) =>
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));

  const updateInvoice = (id, change) => {
    setInvoices((prev) => prev.map((row) => (row.id === id ? { ...row, ...change } : row)));
    INVOICE_KEYS.forEach(clearFieldError);
  };
  // Numbers pasted together ("INV-1, INV-2") become one row each
  const setInvoiceNumber = (id, value) => {
    const [no, ...more] = value.includes(",") ? splitNumbers(value).filter(Boolean) : [value];
    updateInvoice(id, { no: no ?? "" });
    if (more.length) {
      setInvoices((prev) => prev.flatMap((row) => (row.id === id ? [row, ...more.map((n) => withRowId({ no: n }))] : row)));
    }
  };
  const removeInvoice = (row) => {
    if (!isEmptyInvoice({ ...row, no: "" }) && !window.confirm(`Remove invoice ${row.no} with its details and file?`)) return;
    setInvoices((prev) => prev.filter((r) => r.id !== row.id));
    INVOICE_KEYS.forEach(clearFieldError);
  };

  const setValue = (key, kind) => (e) => {
    let v = e.target.value;
    // Amounts: keep the plain number; a pasted "₹ 3,45,423.00" is accepted
    if (isAmountKind(kind)) v = v.replace(/[₹,\s]/g, "");
    if (kind === "int" && !/^\d*$/.test(v)) return;
    if (isAmountKind(kind) && !/^\d*\.?\d{0,2}$/.test(v)) return;
    setValues((prev) => ({ ...prev, [key]: v }));
    clearFieldError(key);
  };

  // Fill the form from the text of an Out of Charge Copy. Fields the PDF does not give are left alone;
  // values already entered that differ are replaced only after a confirm.
  const fillFromOutOfCharge = (result) => {
    window.scrollTo({ top: 0, behavior: "smooth" }); // the fields and the message are above the documents
    if (!result) {
      setNotice(
        "Out of Charge Copy uploaded, but its details could not be read. Auto-fill needs the original ICEGATE PDF, not a scan or photo. Enter the details yourself.",
      );
      return;
    }
    const current = valuesRef.current;
    const found = Object.entries(result.values).filter(([, v]) => v !== "");
    const isAmount = (key) => FIELDS.some(([k, , kind]) => k === key && isAmountKind(kind));
    const differs = ([key, v]) => {
      const old = String(current[key] ?? "").trim();
      return old !== "" && (isAmount(key) ? Number(old) !== Number(v) : old !== v);
    };
    const conflicts = found.filter(differs);

    // Containers: the PDF gives the numbers only. Seal numbers already typed stay with their container.
    const pdfContainers = result.containers.slice(0, MAX_CONTAINERS);
    const rows = containersRef.current.map((r) => ({
      container_no: String(r.container_no).trim().toUpperCase(),
      seal_no: String(r.seal_no).trim(),
    }));
    // A typed row would be lost when its container is not in the PDF
    const lostRows = rows.filter((r) => (r.container_no || r.seal_no) && !pdfContainers.includes(r.container_no));
    const containersDiffer = pdfContainers.length > 0 && lostRows.length > 0;

    // Invoices: a file already uploaded stays with its invoice number
    const pdfInvoices = result.invoices;
    const ownInvoices = invoicesRef.current.filter((row) => !isEmptyInvoice(row));
    const ownInvoice = (no) => ownInvoices.find((row) => row.no.trim() === no);
    const lostInvoices = pdfInvoices.length
      ? ownInvoices.filter((row) => !pdfInvoices.some((p) => p.no === row.no.trim()))
      : [];
    const PDF_KEYS = ["date", "quantity", "unit", "description"]; // what the PDF gives for each invoice
    const changedInvoices = pdfInvoices.flatMap((p) => {
      const own = ownInvoice(p.no);
      return PDF_KEYS.filter((key) => own?.[key].trim() && p[key] && own[key].trim() !== p[key].trim()).map(
        (key) => `${p.no} (${key})`,
      );
    });

    const replace =
      (conflicts.length > 0 || containersDiffer || lostInvoices.length > 0 || changedInvoices.length > 0) &&
      window.confirm(
        `These details differ from the Out of Charge Copy:\n\n${conflicts
          .map(([key, v]) => `${FIELD_LABELS[key]}: ${current[key]} → ${v}`)
          .concat(
            containersDiffer
              ? `Containers not in the PDF: ${lostRows.map((r) => r.container_no || `(seal ${r.seal_no})`).join(", ")}`
              : [],
            lostInvoices.length
              ? `Invoices not in the PDF (removed with their details and file): ${lostInvoices.map((r) => r.no.trim() || "(no number)").join(", ")}`
              : [],
            changedInvoices.length
              ? `Invoice details: ${changedInvoices.join(", ")}`
              : [],
          )
          .join("\n")}\n\nReplace them with the values from the PDF? (Cancel keeps yours and fills only the empty fields.)`,
      );
    const fill = Object.fromEntries(replace ? found : found.filter((entry) => !differs(entry)));
    setValues((prev) => ({ ...prev, ...fill }));
    if (pdfInvoices.length) {
      const merge = (own, p) => {
        const row = own || withRowId({ no: p.no });
        // Quantities and units go together by position: with a different number of them, keep the row's own
        const ownPairs = splitQuantities(row);
        const keepPairs =
          !replace && ownPairs.some((q) => q.quantity || q.unit) && ownPairs.length !== splitQuantities(p).length;
        const filled = PDF_KEYS.map((key) => {
          const keep = (keepPairs && (key === "quantity" || key === "unit")) || (!replace && row[key].trim());
          return [key, p[key] && !keep ? p[key] : row[key]];
        });
        return { ...row, ...Object.fromEntries(filled) };
      };
      setInvoices(
        lostInvoices.length && !replace
          ? ownInvoices.map((row) => {
              const p = pdfInvoices.find((x) => x.no === row.no.trim());
              return p ? merge(row, p) : row;
            })
          : pdfInvoices.map((p) => merge(ownInvoice(p.no), p)),
      );
      INVOICE_KEYS.forEach(clearFieldError);
    }
    const fillContainers = pdfContainers.length > 0 && (replace || !containersDiffer);
    if (fillContainers) {
      setContainers(
        pdfContainers.map((no) => ({
          container_no: no,
          seal_no: rows.find((r) => r.container_no === no)?.seal_no || "",
        })),
      );
      setContainerCount(String(pdfContainers.length));
    }
    setFieldErrors((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([key]) => !(key in fill) && !(fillContainers && key === "container_details")),
      ),
    );

    const missing = Object.keys(result.values)
      .filter((key) => result.values[key] === "")
      .map((key) => FIELD_LABELS[key]);
    if (!pdfInvoices.length) missing.push("Commercial Invoice No");
    INVOICE_FIELDS.forEach(([key, label]) => {
      const without = pdfInvoices.filter((p) => !p[key]).map((p) => p.no);
      if (without.length) missing.push(`${label} (invoice ${without.join(", ")})`);
    });
    setNotice(
      [
        `Details filled from the Out of Charge Copy (BOE ${result.values.boe_no}). Check them before saving.`,
        fillContainers && `${pdfContainers.length} container number(s) filled; enter their seal numbers.`,
        !result.containers.length && "No container numbers found in the PDF.",
        result.containers.length > MAX_CONTAINERS &&
          `The PDF has ${result.containers.length} containers; only the first ${MAX_CONTAINERS} can be entered.`,
        missing.length && `Not found in the PDF: ${missing.join(", ")}.`,
        ...result.warnings,
      ]
        .filter(Boolean)
        .join(" "),
    );
  };

  // Fill the E-Way Bill No read from an uploaded E-Way Bill; a different number already entered is replaced only after a confirm
  const fillEWayBillNo = (no) => {
    if (!no) {
      setDocErrors((prev) => ({
        ...prev,
        [E_WAY_BILL_DOC]: "Uploaded, but the eWay Bill No could not be read. Enter it yourself.",
      }));
      return;
    }
    const old = String(valuesRef.current.e_way_bill ?? "").trim();
    if (
      old &&
      old.replace(/\s/g, "") !== no &&
      !window.confirm(`E-Way Bill No is ${old}, but the uploaded E-Way Bill has ${no}.\n\nReplace it with ${no}?`)
    ) {
      return;
    }
    setValues((prev) => ({ ...prev, e_way_bill: no }));
    clearFieldError("e_way_bill");
    setNotice(`E-Way Bill No ${no} filled from the E-Way Bill. Check it before saving.`);
    focusField("e_way_bill"); // the box is above the documents
  };

  // Step 1: upload right away and keep the returned path (in docs, or where onUploaded puts it)
  const uploadDoc = (key, onUploaded = (path) => setDocs((prev) => ({ ...prev, [key]: path }))) => async (file) => {
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setDocErrors((prev) => ({ ...prev, [key]: `File must be under ${MAX_FILE_MB} MB` }));
      return;
    }
    if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)) {
      setDocErrors((prev) => ({ ...prev, [key]: "Only PDF or image files" }));
      return;
    }
    setUploading((prev) => ({ ...prev, [key]: true }));
    setDocErrors((prev) => ({ ...prev, [key]: "" }));
    clearFieldError(key);
    // Read the picked file while it uploads; a file that cannot be read never blocks the upload
    const reading =
      key === AUTO_FILL_DOC
        ? (/\.pdf$/i.test(file.name) ? readOutOfCharge(file) : Promise.resolve(null)).catch((error) => {
            console.error("Error reading the Out of Charge Copy:", error);
            return null;
          })
        : null;
    const readingEWayBill =
      key === E_WAY_BILL_DOC
        ? readEWayBillNo(file).catch((error) => {
            console.error("Error reading the E-Way Bill:", error);
            return "";
          })
        : null;
    try {
      const form = new FormData();
      form.append("file", file); // field name must be "file"
      const res = await Api.post(UPLOAD_URL, form);
      const path = res?.data?.data?.fileUrl;
      if (!path) throw new Error("No file path returned");
      onUploaded(path);
      if (reading) fillFromOutOfCharge(await reading);
      if (readingEWayBill) fillEWayBillNo(await readingEWayBill);
    } catch (error) {
      console.error(`Error uploading ${key}:`, error);
      setDocErrors((prev) => ({ ...prev, [key]: apiMessage(error, "Upload failed. Try again.") }));
    } finally {
      setUploading((prev) => ({ ...prev, [key]: false }));
    }
  };

  const removeDoc = (key) => () =>
    setDocs((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

  // Container rows: the count box decides how many containers there are.
  // Growing keeps what was typed; shrinking drops the last ones.
  const changeContainerCount = (e) => {
    const raw = e.target.value;
    if (!/^\d*$/.test(raw)) return;
    const n = Math.min(Number(raw || 0), MAX_CONTAINERS);
    setContainerCount(raw === "" ? "" : String(n));
    setContainers((prev) =>
      n <= prev.length
        ? prev.slice(0, n)
        : [...prev, ...Array.from({ length: n - prev.length }, () => ({ container_no: "", seal_no: "" }))],
    );
    clearFieldError("container_details");
  };
  const updateContainer = (index, key, value) => {
    setContainers((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
    clearFieldError("container_details");
  };

  const focusField = (key) => {
    const el = document.getElementById(key);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    }
  };

  const validate = () => {
    const errs = {};
    if (!String(values.boe_no ?? "").trim()) {
      errs.boe_no = "BOE number is required";
    }
    // The details of each invoice are saved by its number, so with several invoices each one needs it
    const usedInvoices = invoices.filter((row) => !isEmptyInvoice(row));
    const badInvoice = usedInvoices.length > 1 ? invoices.findIndex((r) => !isEmptyInvoice(r) && !r.no.trim()) : -1;
    if (badInvoice !== -1) errs.commercial_invoice_no = `Invoice ${badInvoice + 1}: enter the invoice number`;
    const badRow = containers.findIndex(
      (r) => !String(r.container_no).trim() || !String(r.seal_no).trim(),
    );
    if (badRow !== -1) {
      errs.container_details = `Container ${badRow + 1}: enter both container no and seal no (or lower the number of containers)`;
    }
    setFieldErrors(errs);
    if (errs.boe_no) focusField("boe_no");
    else if (badInvoice !== -1) focusField(`invoice_no_${badInvoice}`);
    return Object.keys(errs).length === 0;
  };

  // Put a record (or an empty form) into the form state
  const loadForm = (record) => {
    const form = recordToForm(record);
    setValues(form.values);
    setInvoices(form.invoices);
    setDocs(form.docs);
    setDocErrors({});
    setContainers(form.containers);
    setContainerCount(form.containers.length ? String(form.containers.length) : "");
    setFieldErrors({});
    setFormError("");
    // A record with HSS documents is a Third Party Import
    if (THIRD_PARTY_DOC_KEYS.some((k) => form.docs[k])) setImportType("THIRD_PARTY");
    // A record with the HSS sales/purchase letters is a Multi HSS
    setHssType(MULTI_HSS_DOC_KEYS.some((k) => form.docs[k]) ? "MULTI" : "SINGLE");
    setBaseline(formSnapshot(form.values, form.docs, form.containers, form.invoices));
  };

  // Put a stored draft (if any) over the loaded form. Returns true when one was restored.
  const applyDraft = (recordId) => {
    const draft = readDraft(draftKey(poId, recordId));
    if (!draft) return false;
    const draftContainers = Array.isArray(draft.containers) ? draft.containers : [];
    setValues({ ...EMPTY_VALUES, ...(draft.values || {}) });
    // Drafts from before invoices had their own rows keep them in the API's fields
    const draftInvoices = Array.isArray(draft.invoices) && draft.invoices.length ? draft.invoices : null;
    const draftRows = readInvoiceRows({ ...draft.docs, ...draft.values });
    if (draftInvoices && !("date" in draftInvoices[0])) {
      const { date, quantity, unit } = draftRows[0];
      Object.assign(draftInvoices[0], { date, quantity, unit });
    }
    setInvoices((draftInvoices || draftRows).map(withRowId));
    setDocs(draft.docs || {});
    setContainers(draftContainers);
    setContainerCount(draftContainers.length ? String(draftContainers.length) : "");
    if (draft.importType) setImportType(draft.importType);
    if (draft.hssType) setHssType(draft.hssType);
    return true;
  };

  // Throw away the unsaved changes: back to the empty form or the saved record
  const discardDraft = () => {
    if (!window.confirm("Discard the details you entered and not saved?")) return;
    loadForm(editingRecord);
    setNotice("");
  };

  // Clear the form for the next bill of entry (import type stays as picked)
  const startNewBoe = () => {
    setEditingRecord(null);
    loadForm(null);
    setNotice(applyDraft(null) ? "Your unsaved new bill of entry was restored. Save to keep it." : "");
  };

  // Open a saved record to change it with the update API
  const editRecord = (record) => {
    if (!record?.id) return;
    setEditingRecord(record);
    loadForm(record);
    const restored = applyDraft(record.id);
    setNotice(
      restored
        ? `Editing BOE ${record.boe_no}. Your unsaved changes were restored; Save to keep them.`
        : `Editing BOE ${record.boe_no}. Only the fields you change are sent.`,
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // "Update Details" on the history page opens /import-details/:poId/edit with the record in state
  const recordFromHistory = state?.record;
  useEffect(() => {
    setDraftReady(true);
    if (!isEditRoute) {
      if (applyDraft(null)) setNotice("Your unsaved import details were restored. Save to keep them.");
      return;
    }
    if (recordFromHistory?.id) {
      setSavedRecords([recordFromHistory]);
      editRecord(recordFromHistory);
    } else {
      setFormError(
        "No import details record was selected. Go back to the history and choose a bill of entry to update.",
      );
    }
    // Load once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the draft up to date on every change; remove it once the form matches what is saved
  useEffect(() => {
    if (!draftReady) return;
    const key = draftKey(poId, editingRecord?.id);
    try {
      if (formSnapshot(values, docs, containers, invoices) === baseline) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(
          key,
          JSON.stringify({ savedAt: Date.now(), values, docs, containers, invoices, importType, hssType }),
        );
      }
    } catch {
      // Storage full or blocked: the form still works, only the draft is not kept
    }
  }, [draftReady, poId, editingRecord?.id, values, docs, containers, invoices, importType, hssType, baseline]);

  // Map an API error onto the form: field errors under inputs, the rest in the banner.
  // The form keeps everything as entered so the user can fix and save again.
  const showApiError = (error, fallback) => {
    const status = error?.response?.status;
    const data = error?.response?.data;

    // 409: BOE number already used by another record -> show it under the BOE input
    if (status === 409) {
      const boeError =
        (Array.isArray(data?.errors) && data.errors.find((e) => e?.field === "boe_no")?.message) ||
        data?.message ||
        "This BOE number already exists";
      setFieldErrors({ boe_no: boeError });
      setFormError("");
      focusField("boe_no");
      return;
    }

    if (Array.isArray(data?.errors) && data.errors.length) {
      const byField = {};
      const other = [];
      data.errors.forEach(({ field, message }) => {
        if (FIELD_KEYS.has(field) || DOC_KEYS.includes(field) || field === "container_details") {
          byField[field] = byField[field] ? `${byField[field]}; ${message}` : message;
        } else {
          other.push(message);
        }
      });
      setFieldErrors(byField);
      setFormError([data.message || "Please fix the highlighted fields", ...other].join(" · "));
    } else {
      setFormError(apiMessage(error, fallback));
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    setFormError("");
    setNotice("");
    if (!validate()) return;
    if (anyUploading) {
      setFormError("Wait for the documents to finish uploading.");
      return;
    }

    // Direct Import: HSS documents are left out on insert and cleared (null) on update
    const form = { values, docs: activeDocs, containers, invoices };

    // ----- Update: PUT /import-details/:id with only the changed fields -----
    if (editingRecord?.id) {
      const body = buildUpdateBody(editingRecord, form);
      if (Object.keys(body).length === 0) {
        setNotice("No changes to save.");
        return;
      }
      savingRef.current = true;
      setSaving(true);
      try {
        const res = await Api.put(`${SAVE_URL}/${editingRecord.id}`, body);
        // data is the full record as saved (trimmed text, rounded amounts): it becomes the form state
        const record = res?.data?.data || { ...editingRecord, ...body };
        setEditingRecord(record);
        loadForm(record);
        setSavedRecords((prev) => prev.map((r) => (sameId(r.id, record.id) ? record : r)));
        setNotice(`${res?.data?.message || "Import details updated"} for BOE ${record.boe_no}.`);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (error) {
        // Nothing is saved on a failed update; the form keeps the edits to fix and retry
        if (error?.response?.status === 404) {
          setFormError(apiMessage(error, "Import details not found") + ". It may have been deleted.");
          window.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          showApiError(error, "Failed to update import details");
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
      return;
    }

    // ----- Insert: POST /import-details, one record per bill of entry -----
    const body = buildCreateBody(poId, form);

    savingRef.current = true;
    setSaving(true);
    try {
      const res = await Api.post(SAVE_URL, body);
      const record = res?.data?.data || body;
      setSavedRecords((prev) => [record, ...prev]);
      setEditingRecord(null);
      loadForm(null);
      setNotice(
        `${res?.data?.message || "Import details saved"} for BOE ${record.boe_no ?? body.boe_no}. The form is cleared for the next bill of entry; click a saved BOE below to edit it.`,
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      showApiError(error, "Failed to save import details");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const visibleDocKeys = DOC_KEYS.filter((k) => !hiddenDocKeys.includes(k));
  const uploadedCount = visibleDocKeys.filter((k) => activeDocs[k]).length + invoices.filter((r) => r.doc).length;
  const docCount = visibleDocKeys.length + invoices.length; // one file per commercial invoice
  const invoiceError = INVOICE_KEYS.map((key) => fieldErrors[key]).filter(Boolean).join(" · ");

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1400px] space-y-5">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-700 hover:bg-ink-100"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-ink-950 sm:text-xl">Import Details · PO {poNumber || poId}</h1>
            <p className="text-xs text-ink-500">
              {editingRecord ? `Editing BOE ${editingRecord.boe_no}` : "New bill of entry"} · {uploadedCount}/{docCount} documents uploaded ·{" "}
              {containers.length} container(s)
              {isDirty && (
                <>
                  {" · "}
                  <span className="font-medium text-amber-700">Draft kept on this device (not saved yet)</span>{" "}
                  <button
                    type="button"
                    onClick={discardDraft}
                    disabled={saving}
                    className="font-medium text-ink-600 underline underline-offset-2 hover:text-ink-950"
                  >
                    Discard
                  </button>
                </>
              )}
            </p>
          </div>
        </div>

        {notice && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
            <p className="min-w-0 flex-1 text-sm text-green-800">{notice}</p>
            <button
              type="button"
              onClick={() => setNotice("")}
              className="rounded p-1 text-green-700 hover:bg-green-100"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {formError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{formError}</div>
        )}

        {savedRecords.length > 0 && (
          <div className="card px-4 py-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                Saved on this visit ({savedRecords.length}) · click one to edit
              </p>
              {editingRecord && (
                <button type="button" onClick={startNewBoe} disabled={saving} className="btn-outline px-3 py-1.5 text-xs">
                  <Plus className="h-3.5 w-3.5" /> New bill of entry
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {savedRecords.map((r, i) => {
                const active = sameId(editingRecord?.id, r.id);
                return (
                  <button
                    key={r.id ?? `${r.boe_no}-${i}`}
                    type="button"
                    onClick={() => editRecord(r)}
                    disabled={!r.id || saving || anyUploading}
                    title={r.id ? "Edit this record" : "No record id returned; cannot be edited"}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition ${
                      active
                        ? "bg-ink-950 text-brand-400 ring-ink-950"
                        : "bg-green-50 text-green-800 ring-green-600/20 hover:bg-green-100"
                    }`}
                  >
                    {active ? <Pencil className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    BOE {r.boe_no}
                    {r.boe_date && <> · {String(r.boe_date).slice(0, 10)}</>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-5">
          {/* Import type: Third Party Import adds the HSS documents */}
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">
                Import Type <span className="text-red-500">*</span>
              </h3>
            </div>
            <div className="card-body grid gap-3 sm:grid-cols-2">
              {IMPORT_TYPES.map(([value, label, hint]) => {
                const selected = importType === value;
                return (
                  <label
                    key={value}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                      selected ? "border-brand-500 bg-brand-50 ring-2 ring-brand-400/30" : "border-ink-200 hover:bg-ink-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="import_type"
                      value={value}
                      checked={selected}
                      onChange={() => setImportType(value)}
                      className="mt-0.5 h-4 w-4 accent-ink-950"
                    />
                    <span>
                      <span className="block text-sm font-semibold text-ink-950">{label}</span>
                      <span className="block text-xs text-ink-500">{hint}</span>
                    </span>
                  </label>
                );
              })}
              {/* HSS type: only for a Third Party Import */}
              {isThirdParty && (
                <div className="sm:col-start-2">
                  <label className="label" htmlFor="hss_type">
                    HSS Type <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="hss_type"
                    className="input"
                    value={hssType}
                    onChange={(e) => setHssType(e.target.value)}
                  >
                    {HSS_TYPES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </section>

          {FIELD_SECTIONS.map((section) => (
            <section key={section.title} className="card">
              <div className="card-header">
                <h3 className="card-title">{section.title}</h3>
              </div>
              {section.hasInvoices && (
                <div className="card-body space-y-3">
                  {invoices.map((row, index) => (
                    <InvoiceCard
                      key={row.id}
                      index={index}
                      row={row}
                      many={invoices.length > 1}
                      hasError={Boolean(fieldErrors.commercial_invoice_no) && !row.no.trim() && !isEmptyInvoice(row)}
                      onChange={(change) => updateInvoice(row.id, change)}
                      onNumber={(value) => setInvoiceNumber(row.id, value)}
                      onRemove={() => removeInvoice(row)}
                    />
                  ))}
                  {invoiceError && <p className="text-xs text-red-600">{invoiceError}</p>}
                  <button
                    type="button"
                    onClick={() => setInvoices((prev) => [...prev, withRowId()])}
                    className="btn-outline px-3 py-1.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add another invoice
                  </button>
                </div>
              )}
              {section.fields.length > 0 && (
                <div className="card-body grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {section.fields.map(([key, label, kind]) => (
                    <div key={key}>
                      <label className="label" htmlFor={key}>
                        {label} {REQUIRED_FIELDS.has(key) && <span className="text-red-500">*</span>}
                      </label>
                      {isAmountKind(kind) ? (
                        <>
                          {/* Typing: plain number. Otherwise: ₹ 3,45,423.00 */}
                          <input
                            id={key}
                            type="text"
                            inputMode="decimal"
                            value={focusedAmount === key ? values[key] : formatInr(values[key])}
                            onChange={setValue(key, kind)}
                            onFocus={() => setFocusedAmount(key)}
                            onBlur={() => setFocusedAmount(null)}
                            placeholder="₹ 0.00"
                            className={`input text-right font-semibold tabular-nums ${fieldErrors[key] ? "border-red-400" : ""}`}
                          />
                          {formatInrShort(values[key]) && formatInrShort(values[key]) !== formatInr(values[key]) && (
                            <p className="mt-1 text-right text-xs font-semibold text-ink-600">
                              = {formatInrShort(values[key])}
                            </p>
                          )}
                        </>
                      ) : (
                        <input
                          id={key}
                          type={kind === "date" ? "date" : "text"}
                          inputMode={kind === "int" ? "numeric" : undefined}
                          value={values[key]}
                          onChange={setValue(key, kind)}
                          placeholder={kind === "int" ? "0" : ""}
                          className={`input ${fieldErrors[key] ? "border-red-400" : ""}`}
                        />
                      )}
                      {fieldErrors[key] && <p className="mt-1 text-xs text-red-600">{fieldErrors[key]}</p>}
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}

          {/* Container details: enter how many, then fill each one (two per row) */}
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">Container details</h3>
            </div>
            <div className="card-body space-y-4">
              <div className="max-w-xs">
                <label className="label" htmlFor="container_count">
                  Number of containers
                </label>
                <input
                  id="container_count"
                  type="text"
                  inputMode="numeric"
                  value={containerCount}
                  onChange={changeContainerCount}
                  placeholder="e.g. 3"
                  className="input"
                />
                <p className="mt-1 text-xs text-ink-500">Up to {MAX_CONTAINERS}. Lowering the number removes the last containers.</p>
              </div>

              {containers.length > 0 && (
                <div className="grid gap-3 md:grid-cols-2">
                  {containers.map((row, index) => {
                    const incomplete = fieldErrors.container_details && (!String(row.container_no).trim() || !String(row.seal_no).trim());
                    return (
                      <div
                        key={index}
                        className={`rounded-lg border p-3 ${incomplete ? "border-red-300 bg-red-50" : "border-ink-200 bg-white"}`}
                      >
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">Container {index + 1}</p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="label" htmlFor={`container_no_${index}`}>
                              Container No
                            </label>
                            <input
                              id={`container_no_${index}`}
                              value={row.container_no}
                              onChange={(e) => updateContainer(index, "container_no", e.target.value)}
                              className="input"
                              placeholder="Container number"
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor={`seal_no_${index}`}>
                              Seal No
                            </label>
                            <input
                              id={`seal_no_${index}`}
                              value={row.seal_no}
                              onChange={(e) => updateContainer(index, "seal_no", e.target.value)}
                              className="input"
                              placeholder="Seal number"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {fieldErrors.container_details && (
                <p className="text-xs text-red-600">{fieldErrors.container_details}</p>
              )}
            </div>
          </section>

          {/* Documents */}
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">Documents</h3>
              <p className="text-xs text-ink-500">
                PDF or image, up to {MAX_FILE_MB} MB each. Each file uploads as soon as you pick it. The Out of Charge
                Copy PDF also fills the details above, and the E-Way Bill fills the E-Way Bill No.
              </p>
            </div>
            <div className="card-body space-y-5">
              {DOC_SECTIONS.filter((section) => !section.thirdPartyOnly || isThirdParty).map((section) => (
                <div key={section.title}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">
                    <FileText className="mr-1 inline h-3.5 w-3.5" />
                    {section.title}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {section.hasInvoices &&
                      invoices.map((row, index) => {
                        const slot = `commercial_invoice_doc:${row.id}`;
                        return (
                          <DocSlot
                            key={slot}
                            label={invoices.length > 1 ? `Commercial Invoice ${row.no.trim() || index + 1}` : "Commercial Invoice"}
                            path={row.doc}
                            uploading={!!uploading[slot]}
                            error={docErrors[slot]}
                            onPick={uploadDoc(slot, (path) => updateInvoice(row.id, { doc: path }))}
                            onRemove={() => updateInvoice(row.id, { doc: "" })}
                          />
                        );
                      })}
                    {section.docs.filter(([key]) => !hiddenDocKeys.includes(key)).map(([key, label]) => (
                      <DocSlot
                        key={key}
                        label={label}
                        path={docs[key]}
                        uploading={!!uploading[key]}
                        error={docErrors[key] || fieldErrors[key]}
                        onPick={uploadDoc(key)}
                        onRemove={removeDoc(key)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="sticky bottom-0 flex items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white/95 px-4 py-3 shadow-pop backdrop-blur">
          <p className="text-xs text-ink-500">
            {anyUploading
              ? "Uploading documents…"
              : editingRecord
                ? "Only the fields you changed are sent · empty a field to clear it (BOE No cannot be cleared)"
                : "BOE No is required and must be unique · every other field is optional"}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => navigate(-1)} disabled={saving} className="btn-outline">
              Cancel
            </button>
            <button type="button" onClick={handleSave} disabled={saving || anyUploading} className="btn-primary">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? "Saving…" : editingRecord ? "Update Import Details" : "Save Import Details"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// /import-details             -> choose an Import PO (then its history page, ImportDetailsHistory)
// /import-details/:poId/new   -> form for a new bill of entry
// /import-details/:poId/edit  -> form updating the record passed in location state
const ImportDetails = () => {
  const { poId } = useParams();
  return poId ? <ImportDetailsForm poId={poId} /> : <ImportPoPicker />;
};

export default ImportDetails;
