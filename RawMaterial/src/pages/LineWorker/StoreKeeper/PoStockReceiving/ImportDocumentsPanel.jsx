import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Eye,
  FileImage,
  FileText,
  FileX2,
  Loader2,
  Package,
  Printer,
  Search,
  Ship,
} from "lucide-react";
import { toFileUrl } from "../../../Contractor/helpers";
import { documentRows, readInvoiceRows } from "../../../ImportDetails/invoices";
import { printDocument } from "./printDocument";

// Document fields of a PO's import details, grouped as in the import details API guide.
// Names are spelled exactly as the API sends them (packeging, malter, aggrement, custome).
const DOC_SECTIONS = [
  {
    title: "Shipping",
    docs: [
      ["commercial_invoice_doc", "Commercial Invoice"],
      ["country_origin_doc", "Country of Origin"],
      ["packeging_list_doc", "Packing List"],
      ["house_bill_of_loading", "House Bill of Lading"],
      ["malter_bill_of_loading", "Master Bill of Lading"],
    ],
  },
  {
    title: "HSS (Third Party)",
    thirdPartyOnly: true,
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
    title: "Clearance & Transport",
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
const THIRD_PARTY_DOC_KEYS = DOC_SECTIONS.filter(
  (s) => s.thirdPartyOnly,
).flatMap((s) => s.docs.map(([k]) => k));

// "2027-01-31T00:00:00.000Z" -> "31 Jan 2027" (the calendar date as sent, no timezone shift)
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const formatDate = (v) => {
  const m = String(v ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "—";
};

const isImagePath = (path) =>
  /\.(jpe?g|png|webp|gif)$/i.test(String(path ?? ""));

// Per-record figures used in the header and summary
const recordInfo = (record) => {
  const isThirdParty = THIRD_PARTY_DOC_KEYS.some((k) => record[k]);
  // Every commercial invoice has its own document line
  const sections = DOC_SECTIONS.filter(
    (s) => !s.thirdPartyOnly || isThirdParty,
  ).map((s) => ({ ...s, docs: documentRows(s.docs, record) }));
  const docs = sections.flatMap((s) => s.docs);
  const uploaded = docs.filter((d) => d.path).length;
  const containers = Array.isArray(record.container_details)
    ? record.container_details.length
    : 0;
  return { isThirdParty, sections, total: docs.length, uploaded, containers };
};

const Fact = ({ label, value }) => (
  <div className="min-w-0 rounded-lg bg-ink-50 px-3 py-2 ring-1 ring-inset ring-ink-200">
    <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-500">
      {label}
    </p>
    <p
      className="mt-0.5 truncate text-sm font-semibold text-ink-950"
      title={typeof value === "string" ? value : undefined}
    >
      {value}
    </p>
  </div>
);

// One document line: file icon, name, status, View
const DocumentRow = ({ label, path }) => {
  const url = toFileUrl(path);
  if (!url) {
    return (
      <li className="flex items-center gap-3 px-3 py-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-400">
          <FileX2 className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-ink-500">
          {label}
        </span>
        <span className="shrink-0 text-xs font-medium text-ink-400">
          Not uploaded
        </span>
      </li>
    );
  }
  const Icon = isImagePath(path) ? FileImage : FileText;
  return (
    <li className="group flex items-center gap-3 px-3 py-2.5 hover:bg-brand-50/60">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-green-100 text-green-700">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink-900">
          {label}
        </span>
        <span className="flex items-center gap-1 text-[11px] font-medium text-green-700">
          <CheckCircle2 className="h-3 w-3" /> Uploaded
        </span>
      </span>
      <div className="flex shrink-0 items-center gap-1.5">
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          title={`Open ${label}`}
          className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-800 hover:border-ink-950 hover:bg-ink-950 hover:text-brand-400"
        >
          <Eye className="h-3.5 w-3.5" /> View
        </a>
        <PrintButton url={url} label={label} />
      </div>
    </li>
  );
};

const PrintButton = ({ url, label }) => {
  const [printing, setPrinting] = useState(false);
  const handlePrint = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printDocument(url, label);
    } finally {
      setPrinting(false);
    }
  };
  return (
    <button
      type="button"
      onClick={handlePrint}
      disabled={printing}
      title={`Print ${label}`}
      aria-label={`Print ${label}`}
      className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-800 hover:border-brand-500 hover:bg-brand-400 hover:text-ink-950 disabled:cursor-wait disabled:opacity-60"
    >
      {printing ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Printer className="h-3.5 w-3.5" />
      )}
      <span className="hidden sm:inline">Print</span>
    </button>
  );
};

// Document cards of one import details record, one card per group (also used by Import Details History)
export const ImportDocumentCards = ({ record }) => {
  const { sections } = recordInfo(record);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {sections.map((section) => {
        const done = section.docs.filter((d) => d.path).length;
        return (
          <div
            key={section.title}
            className="overflow-hidden rounded-xl border border-ink-200 bg-white"
          >
            <div className="flex items-center justify-between border-b border-ink-100 bg-ink-50 px-3 py-2">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-700">
                {section.title}
              </p>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  done === section.docs.length
                    ? "bg-green-100 text-green-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {done}/{section.docs.length}
              </span>
            </div>
            <ul className="divide-y divide-ink-100">
              {section.docs.map(({ key, label, path }) => (
                <DocumentRow key={key} label={label} path={path} />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
};

// ---------- One bill of entry ----------
const BoeBlock = ({ record, index, open, onToggle }) => {
  const { isThirdParty, total, uploaded, containers } = recordInfo(record);
  const pct = total ? Math.round((uploaded / total) * 100) : 0;
  const complete = uploaded === total;

  return (
    <section className="overflow-hidden rounded-xl border border-ink-200 bg-white">
      {/* Header: BOE identity + document progress; click to open */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-col gap-3 px-4 py-4 text-left hover:bg-ink-50/70 sm:flex-row sm:items-center"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink-950 text-sm font-bold text-brand-400">
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-500">
              Bill of Entry
            </p>
            <p className="break-all text-base font-bold text-ink-950">
              {record.boe_no || "—"}
            </p>
          </div>
          <span
            className={`ml-auto shrink-0 sm:ml-2 ${isThirdParty ? "badge-purple" : "badge-gray"}`}
          >
            {isThirdParty ? "Third Party" : "Direct"}
          </span>
        </div>

        <div className="flex items-center gap-3 sm:w-64">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-ink-600">Documents</span>
              <span
                className={`font-bold tabular-nums ${complete ? "text-green-700" : "text-amber-700"}`}
              >
                {uploaded}/{total}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-ink-200">
              <div
                className={`h-full rounded-full ${complete ? "bg-green-500" : "bg-brand-400"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-ink-500 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </div>
      </button>

      {open && (
        <div className="space-y-4 border-t border-ink-200 bg-ink-50/40 px-4 py-4">
          {/* Key facts */}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Fact label="BOE Date" value={formatDate(record.boe_date)} />
            <Fact
              label="Commercial Invoice"
              value={record.commercial_invoice_no || "—"}
            />
            <Fact
              label="Invoice Date"
              value={[...new Set(readInvoiceRows(record).map((row) => formatDate(row.date)))].join(", ")}
            />
            <Fact
              label="Containers"
              value={
                <span className="inline-flex items-center gap-1">
                  <Package className="h-3.5 w-3.5 text-ink-500" /> {containers}
                </span>
              }
            />
          </div>

          {/* Documents, one card per group */}
          <ImportDocumentCards record={record} />
        </div>
      )}
    </section>
  );
};

// Read-only import documents of the bill of entry (BOE) the user typed on the receiving page.
// record: the PO's importDetails entry whose boe_no matches the typed BOE (null when none matches)
// boeNo:  the typed BOE number ("" when nothing is typed yet)
const ImportDocumentsPanel = ({ record, boeNo }) => {
  const [open, setOpen] = useState(true);
  const info = record ? recordInfo(record) : null;

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-ink-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-300 text-ink-950">
            <Ship className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-ink-950">
              Import Documents
            </h3>
            <p className="text-xs text-ink-500">
              Documents of the BOE number entered above · view only
            </p>
          </div>
        </div>
        {info && (
          <span
            className={
              info.uploaded === info.total ? "badge-green" : "badge-yellow"
            }
          >
            {info.uploaded}/{info.total} documents
          </span>
        )}
      </div>

      <div className="p-4 sm:p-5">
        {record ? (
          <BoeBlock
            record={record}
            index={0}
            open={open}
            onToggle={() => setOpen((o) => !o)}
          />
        ) : (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-ink-300 px-4 py-10 text-center">
            {boeNo ? (
              <>
                <FileX2 className="mb-2 h-8 w-8 text-red-500" />
                <p className="text-sm font-semibold text-red-700">
                  BOE No details not found for {boeNo}
                </p>
                <p className="text-xs text-ink-600">
                  Please enter the correct BOE No, otherwise please contact Head
                  Office.
                </p>
              </>
            ) : (
              <>
                <Search className="mb-2 h-8 w-8 text-ink-300" />
                <p className="text-sm font-semibold text-ink-800">
                  Enter the BOE number
                </p>
                <p className="text-xs text-ink-500">
                  Its import documents will show here.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ImportDocumentsPanel;
