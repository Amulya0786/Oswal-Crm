import type { Role } from "@/lib/types";

const ADMIN_ONLY = ["/health", "/import"];
const REMOVED = ["/leave", "/expenses", "/contracts", "/map", "/attendance", "/connect", "/assist", "/developers"];

const BLOCKED: Partial<Record<Role, string[]>> = {
  CALL_CENTRE: ["/masters", "/reports", "/import", "/settings", "/security", "/connect", "/performance", "/assist", "/analytics", "/exports"],
  CALL_CLOSER: ["/masters", "/reports", "/import", "/settings", "/security", "/connect", "/performance", "/assist", "/analytics", "/exports"],
  OEM_PARTNER: ["/masters", "/settings", "/security", "/import", "/connect", "/performance", "/assist", "/analytics"],
};

export function pathAllowed(role: Role, pathname: string) {
  if (REMOVED.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return false;
  if (role !== "ADMIN" && ADMIN_ONLY.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return false;
  if (pathname === "/assign" || pathname.startsWith("/assign/")) {
    if (role !== "ADMIN" && role !== "STATE_HEAD" && role !== "AREA_MANAGER") return false;
  }
  const list = BLOCKED[role] ?? [];
  return !list.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
