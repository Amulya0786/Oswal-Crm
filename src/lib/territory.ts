import type { SessionUser } from "@/lib/types";

export function stateScoped(user: Pick<SessionUser, "role" | "stateIds">) {
  return user.role === "STATE_HEAD" || user.role === "AREA_MANAGER";
}

export function allowedStateIds(user: Pick<SessionUser, "role" | "stateIds">) {
  if (!stateScoped(user)) return null;
  return user.stateIds.length ? user.stateIds : ["none"];
}

export function customerInTerritory(
  user: Pick<SessionUser, "role" | "stateIds" | "districtIds">,
  customer: { stateId: string | null; districtId: string | null },
) {
  if (user.role === "STATE_HEAD") return Boolean(customer.stateId && user.stateIds.includes(customer.stateId));
  if (user.role === "AREA_MANAGER") return Boolean(customer.districtId && user.districtIds.includes(customer.districtId));
  return true;
}
