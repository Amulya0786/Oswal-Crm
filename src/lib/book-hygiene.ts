import { normalizePhone } from "./mask";

export const BOOK_CALL_TYPES = [
  { id: "BREAKDOWN", label: "Breakdown" },
  { id: "INSURANCE", label: "Insurance" },
  { id: "INSTALLATION", label: "Installation" },
] as const;

const INSTALL_ISSUES = new Set(["installation pending", "other"]);
const INSURANCE_ISSUES = new Set(["motor burnt", "panel fault", "cable fault", "leakage", "pump not starting", "other"]);
const HIDDEN_BREAKDOWN = new Set(["installation pending", "scheme inspection"]);

export function tidyMobileInput(value: string) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length >= 12) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.replace(/^0+/, "");
  return digits.slice(0, 10);
}

export function tidyCode(value: string | null | undefined) {
  return String(value ?? "").trim().toUpperCase();
}

export function issuesForCallType<T extends { name: string }>(issues: T[], callType: string) {
  const named = (row: T) => row.name.trim().toLowerCase();
  if (callType === "INSTALLATION") return issues.filter((row) => INSTALL_ISSUES.has(named(row)));
  if (callType === "INSURANCE") return issues.filter((row) => INSURANCE_ISSUES.has(named(row)));
  return issues.filter((row) => !HIDDEN_BREAKDOWN.has(named(row)));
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
