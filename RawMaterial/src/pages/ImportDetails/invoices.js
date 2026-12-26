// A bill of entry can have several commercial invoices, each with its own date, quantity, unit, file and description.
// The API has one field for each of these. With one invoice each field is the plain value; several are kept as:
//   commercial_invoice_no    "INV-1, INV-2"
//   commercial_invoice_doc   "/path1.pdf, /path2.jpg" (an invoice without a file leaves its place empty)
//   commodity_discription    "Invoice INV-1 [Date 2026-11-19, Qty 50, Unit PCS]: Solar cell\nInvoice INV-2: Glass"
//   commercial_invoice_date  the first invoice's date
//   quantity                 empty: several quantities are never added up
//   unit                     each different unit once: "PCS, KGS"
// An invoice can have several quantities, each with its unit (one per item). A row keeps them by position as
// quantity "100; 50" and unit "PCS; KGS"; they are saved in the description label, also when there is one invoice.

const text = (v) => String(v ?? "").trim();
export const splitNumbers = (v) => String(v ?? "").split(",").map((part) => part.trim());

export const EMPTY_INVOICE = { no: "", date: "", quantity: "", unit: "", doc: "", description: "" };
export const isEmptyInvoice = (row) =>
  Object.keys(EMPTY_INVOICE).every((key) => !text(row[key]).replace(key === "quantity" || key === "unit" ? /[;\s]/g : "", ""));

// Row -> [{ quantity, unit }], at least one
export const splitQuantities = (row) => {
  const quantities = text(row.quantity).split(";");
  const units = text(row.unit).split(";");
  return Array.from({ length: Math.max(quantities.length, units.length) }, (_, i) => ({
    quantity: text(quantities[i]),
    unit: text(units[i]),
  }));
};
// [{ quantity, unit }] -> the row's { quantity, unit }
export const joinQuantities = (pairs) => ({
  quantity: pairs.map((p) => text(p.quantity)).join("; "),
  unit: pairs.map((p) => text(p.unit).replace(/;/g, ",")).join("; "),
});
const usedQuantities = (row) => splitQuantities(row).filter((p) => p.quantity || p.unit);

const writeLabel = (row) => {
  const pairs = usedQuantities(row);
  const { quantity, unit } = joinQuantities(pairs);
  const details = [
    text(row.date) && `Date ${text(row.date)}`,
    pairs.some((p) => p.quantity) && `Qty ${quantity}`,
    pairs.some((p) => p.unit) && `Unit ${unit.replace(/\]/g, ")")}`,
  ].filter(Boolean);
  return `Invoice ${text(row.no)}${details.length ? ` [${details.join(", ")}]` : ""}:`;
};
const DETAILS = /^(?: \[(?:Date (\d{4}-\d{2}-\d{2}))?(?:, )?(?:Qty (\d*(?:; \d*)*))?(?:, )?(?:Unit ([^\]]+))?\])?:/;
// The label of invoice `no` at the start of a line, or null
const readLabel = (line, no) => {
  const start = `Invoice ${no}`;
  return line.startsWith(start) ? DETAILS.exec(line.slice(start.length)) : null;
};

// API record -> [{ no, date, quantity, unit, doc, description }] (all text), always at least one row
export const readInvoiceRows = (record) => {
  const numbers = splitNumbers(record?.commercial_invoice_no).filter(Boolean);
  const doc = text(record?.commercial_invoice_doc);
  const description = text(record?.commodity_discription);
  const plain = {
    date: text(record?.commercial_invoice_date).slice(0, 10), // may come back as a full ISO date-time
    quantity: text(record?.quantity),
    unit: text(record?.unit),
  };
  if (numbers.length < 2) {
    const no = numbers[0] || "";
    // One invoice has a label only when it has several quantities
    const label = readLabel(description, no);
    if (!label || !/;/.test(`${label[2] || ""}${label[3] || ""}`)) return [{ no, ...plain, doc, description }];
    const [found, , quantity = "", unit = ""] = label;
    return [{ no, date: plain.date, quantity, unit, doc, description: description.slice(`Invoice ${no}`.length + found.length).trim() }];
  }

  const paths = doc.split(",").map((part) => part.trim());
  const rows = numbers.map((no, i) => ({ ...EMPTY_INVOICE, no, doc: paths[i] || "" }));
  const lines = numbers.map(() => []);
  let current = -1;
  description.split(/\r?\n/).forEach((line) => {
    const next = numbers.findIndex((no, i) => i > current && readLabel(line, no));
    if (next === -1) {
      // Text without a label (records saved before invoices had their own description) goes to the first invoice
      lines[Math.max(current, 0)].push(line);
      return;
    }
    current = next;
    const [label, date = "", quantity = "", unit = ""] = readLabel(line, numbers[next]);
    Object.assign(rows[next], { date, quantity, unit });
    lines[next].push(line.slice(`Invoice ${numbers[next]}`.length + label.length));
  });
  // Records saved before invoices had their own date, quantity and unit: show the saved ones on the first invoice
  if (rows.every((row) => !row.date && !row.quantity && !row.unit)) Object.assign(rows[0], plain);
  return rows.map((row, i) => ({ ...row, description: lines[i].join("\n").trim() }));
};

// Rows -> the API fields (null when empty)
export const writeInvoiceRows = (rows) => {
  const used = rows.filter((row) => !isEmptyInvoice(row));
  const many = used.length > 1;
  const docs = used.map((row) => (many ? text(row.doc).replace(/,/g, "%2C") : text(row.doc)));
  while (docs.length && !docs[docs.length - 1]) docs.pop();
  const pairs = used.flatMap(usedQuantities);
  const units = [...new Set(pairs.map((p) => p.unit).filter(Boolean))];
  const labelled = many || pairs.length > 1;
  return {
    commercial_invoice_no: used.map((row) => text(row.no)).join(", ") || null,
    commercial_invoice_date: used.map((row) => text(row.date)).find(Boolean) || null,
    quantity: !labelled && pairs[0]?.quantity ? parseInt(pairs[0].quantity, 10) : null,
    unit: units.join(", ") || null,
    commercial_invoice_doc: docs.join(", ") || null,
    commodity_discription: labelled
      ? used
          .filter((row) => text(row.date) || text(row.description) || usedQuantities(row).length)
          .map((row) => `${writeLabel(row)} ${text(row.description)}`.trim())
          .join("\n") || null
      : text(used[0]?.description) || null,
  };
};

// Document list of a record: [key, label] pairs -> [{ key, label, path }], with one line per commercial invoice
export const documentRows = (docs, record) =>
  docs.flatMap(([key, label]) => {
    if (key !== "commercial_invoice_doc") return [{ key, label, path: record[key] }];
    const rows = readInvoiceRows(record);
    return rows.map((row, i) => ({
      key: `${key}_${i}`,
      label: rows.length > 1 ? `${label} ${row.no}` : label,
      path: row.doc,
    }));
  });
