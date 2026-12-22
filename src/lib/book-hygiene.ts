import { normalizePhone } from "./mask";
import { validateSerial } from "./quality";

export const BOOK_CALL_TYPES = [
  { id: "BREAKDOWN", label: "Breakdown" },
  { id: "INSURANCE", label: "Insurance" },
  { id: "INSTALLATION", label: "Installation" },
] as const;

export const INSTALL_FAULTS = [
  "Installation pending",
  "Pipe Damaged",
  "Site Not Ready",
  "Civil Work Pending",
  "Borewell Issue",
  "Material Short / Damaged",
  "Commissioning Pending",
  "Complete Row Material Not Provided",
  "Complete Installation not done",
  "Wrong Material Provided at site",
  "Head Selection Issue",
  "Other",
] as const;

export const INSURANCE_FAULTS = [
  "Motor burnt",
  "Panel fault",
  "Cable fault",
  "Leakage",
  "Pump not starting",
  "Natural Disaster Issue",
  "Pumpset Theft",
  "Panel Theft / Damage",
  "Wire / Cable Theft",
  "Lightning / Storm Damage",
  "Fire Damage",
  "Solar Module Damage",
  "Controller Stolen",
  "Wire Theft",
  "Module/Panel Theft",
  "Module Burnt",
  "Pumpset theft",
  "Other",
] as const;

const INSTALL_ISSUES = new Set(INSTALL_FAULTS.map((name) => name.toLowerCase()));
const INSURANCE_ISSUES = new Set(INSURANCE_FAULTS.map((name) => name.toLowerCase()));
const HIDDEN_BREAKDOWN = new Set(["installation pending", "scheme inspection"]);

export function isLegacyComboFault(name: string | null | undefined) {
  return String(name ?? "").includes(",");
}

export function tidyMobileInput(value: string) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length >= 12) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.replace(/^0+/, "");
  return digits.slice(0, 10);
}

export function tidyCode(value: string | null | undefined) {
  return String(value ?? "").trim().toUpperCase();
}

export function issuesForCallType<T extends { name: string }>(issues: T[], callType: string, query = "") {
  const named = (row: T) => row.name.trim().toLowerCase();
  const needle = query.trim().toLowerCase();
  const scoped = callType === "INSTALLATION"
    ? issues.filter((row) => INSTALL_ISSUES.has(named(row)))
    : callType === "INSURANCE"
      ? issues.filter((row) => INSURANCE_ISSUES.has(named(row)))
      : issues.filter((row) => !HIDDEN_BREAKDOWN.has(named(row)));
  const searched = needle ? scoped.filter((row) => named(row).includes(needle)) : scoped;
  if (needle) return searched;
  return searched.filter((row) => !isLegacyComboFault(row.name));
}

export type BookCheckInput = {
  phone: string;
  customerName: string;
  stateId: string;
  districtId: string;
  categoryId: string;
  productId: string;
  callType: string;
  natureId: string;
  serial: string;
  serialUnavailable: boolean;
  serialReason: string;
  portal: string;
  portalNo: string;
  saralId: string;
  remarks: string;
  remarksNeeded: boolean;
};

export function bookCardChecks(input: BookCheckInput) {
  const serialNeeded = serialRequiredFor(input.callType);
  const portalRequired = Boolean(input.portal);
  const mobileOk = /^[6-9]\d{9}$/.test(input.phone);
  const nameOk = input.customerName.trim().length >= 2;
  const serialOk = !serialNeeded || input.serialUnavailable || validateSerial(input.serial).ok;
  const card1 = [mobileOk, nameOk, Boolean(input.stateId), Boolean(input.districtId)];
  const card2 = [
    Boolean(input.categoryId),
    Boolean(input.productId),
    serialOk,
    !input.serialUnavailable || Boolean(input.serialReason),
    !portalRequired || Boolean(input.portalNo.trim() || input.saralId.trim()),
  ];
  const card3 = [Boolean(input.callType), Boolean(input.natureId), !input.remarksNeeded || Boolean(input.remarks.trim())];
  const left = (rows: boolean[]) => rows.filter((ok) => !ok).length;
  const total = card1.length + card2.length + card3.length;
  const missing = left(card1) + left(card2) + left(card3);
  return {
    mobileOk,
    nameOk,
    serialOk,
    serialNeeded,
    portalRequired,
    card1Left: left(card1),
    card2Left: left(card2),
    card3Left: left(card3),
    filled: total - missing,
    total,
    ready: missing === 0,
  };
}

export function companyForCategory(
  category: { companyCode?: string | null; name?: string } | undefined,
  companies: { id: string; code?: string; name?: string; shortName?: string }[],
) {
  const code = String(category?.companyCode ?? "").toUpperCase();
  if (!code) return null;
  return companies.find((row) => String(row.code ?? "").toUpperCase() === code) ?? null;
}

export function shouldSuggestDistrictPincodes(stateId: string, districtId: string, pincode: string) {
  return Boolean(stateId && districtId && !pincode);
}

export function productFitsCategory(
  product: { categoryId?: string | null; name: string; companyId?: string },
  category: { id: string; name: string } | undefined,
  companyId?: string,
) {
  if (!category) return !companyId || !product.companyId || product.companyId === companyId;
  const productName = product.name.trim().toLowerCase();
  const categoryName = category.name.trim().toLowerCase();
  const jobCategory = categoryName === "installation" || categoryName === "insurance" || categoryName === "mobile application";
  if (!jobCategory && companyId && product.companyId && product.companyId !== companyId) return false;
  if (categoryName === "installation") return true;
  if (categoryName === "insurance") {
    return /(solar|panel|module|inverter|rooftop|controller|structure|pump)/.test(productName) || product.categoryId === category.id;
  }
  if (categoryName === "mobile application") {
    return product.categoryId === category.id || /(mobile|rms|iot|\bapp\b)/.test(productName);
  }
  if (companyId && product.companyId && product.companyId !== companyId) return false;
  if (product.categoryId && product.categoryId === category.id) return true;
  if (categoryName && (productName.includes(categoryName) || categoryName.includes(productName))) return true;
  if (categoryName === "solar" && productName.includes("solar")) return true;
  if (categoryName === "domestic" && /(domestic|mini|submersible|monoblock|openwell|agriculture|priming|induction|motor)/.test(productName)) return true;
  if (categoryName.includes("wire") && /(solar|wire|cable)/.test(productName)) return true;
  return false;
}

export function productsForBooking<T extends { categoryId?: string | null; name: string; companyId?: string }>(
  products: T[],
  category: { id: string; name: string } | undefined,
  companyId?: string,
) {
  const matched = products.filter((row) => productFitsCategory(row, category, companyId));
  if (matched.length) return matched;
  const companyRows = products.filter((row) => !companyId || !row.companyId || row.companyId === companyId);
  return companyRows.length ? companyRows : products;
}

export function serialConflictBanner(reason: string | null | undefined, duplicates: { ticketNo?: string; basis?: string }[] = []) {
  const serialHit = duplicates.find((row) => (row.basis ?? "").includes("serial"));
  const text = String(reason ?? "");
  if (serialHit?.ticketNo || /serial/i.test(text)) {
    const ticketNo = serialHit?.ticketNo || text.match(/OPL[-A-Z0-9]+/i)?.[0] || "this serial";
    return `Booking blocked: open complaint ${ticketNo} already exists for this serial number.`;
  }
  return text;
}

export function canAssignOnDesk(role: string | null | undefined) {
  return role === "ADMIN" || role === "STATE_HEAD" || role === "AREA_MANAGER";
}

export function canUseWhatsApp(role: string | null | undefined) {
  return role !== "CALL_CENTRE";
}

export function isOtherIssue(name: string | null | undefined) {
  return String(name ?? "").trim().toLowerCase() === "other";
}

export function serialRequiredFor(callType: string) {
  return callType === "BREAKDOWN" || callType === "INSURANCE";
}

export function hpFromProductName(name: string | null | undefined) {
  const match = String(name ?? "").match(/(\d+(?:\.\d+)?)\s*(?:HP|kW|W)\b/i);
  return match ? match[0].replace(/\s+/g, " ") : "";
}

export function deskMobileOk(value: string) {
  return /^[6-9]\d{9}$/.test(normalizePhone(tidyMobileInput(value)));
}
