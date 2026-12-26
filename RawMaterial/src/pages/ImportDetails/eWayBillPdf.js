// Reads the eWay Bill No from an uploaded E-Way Bill (PDF, scan or photo), in the browser.
import { extractDocumentText } from "../../utils/documentNumberMatch";

// Printed as "eWay Bill No: 6322 3058 5657"; always 12 digits
const LABELLED = /e\s?-?\s?way\s*bill\s*(?:no|number)\s*\.?\s*[:-]?\s*(\d{4} ?\d{4} ?\d{4})(?!\d)/i;

// Text of the document -> "632230585657" ("" when there is none)
export const findEWayBillNo = (text) => (LABELLED.exec(text)?.[1] || "").replace(/ /g, "");

export const readEWayBillNo = async (file) => findEWayBillNo((await extractDocumentText(file)).text);
