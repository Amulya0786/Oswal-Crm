import { isPortalTicket } from "@/lib/portal";

const INTERNAL_CLOSED = new Set(["CLOSED", "CLOSED_UNVERIFIED", "HAPPY_CALLING"]);

export function portalLooksClosed(portalStatus: string | null | undefined) {
  const text = String(portalStatus ?? "").trim().toLowerCase();
  if (!text) return false;
  return /(^|[^a-z])(closed|resolved|completed|close)([^a-z]|$)/.test(text);
}

/** Internal close with the portal still open is a mismatch staff must chase. */
export function portalMismatch(input: { portal: string | null | undefined; status: string; portalStatus: string | null | undefined }) {
  if (!isPortalTicket(input.portal)) return false;
  if (!INTERNAL_CLOSED.has(input.status)) return false;
  return !portalLooksClosed(input.portalStatus);
}

export function missingPortalProof(kinds: string[]) {
  const set = new Set(kinds.map((kind) => kind.toUpperCase()));
  const missing: string[] = [];
  if (![...set].some((kind) => ["SITE_VIDEO", "VIDEO"].includes(kind))) missing.push("site video");
  if (![...set].some((kind) => ["JCR", "JCR_SIGNED", "FARMER_SATISFACTION"].includes(kind))) missing.push("signed JCR");
  return missing;
}
