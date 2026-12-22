import { portalLabel } from "@/lib/portal";
import type { ComplaintFilters } from "@/lib/types";

type Named = { id: string; name: string };

const SORT_LABEL: Record<string, string> = {
  penalty: "Highest ₹ Penalty First",
  oldest: "Oldest First",
  stale: "Stale >5d",
  newest: "Newest First",
};

export function complaintQueueHref(filters: ComplaintFilters) {
  if (filters.status === "OPEN") return "/complaints?status=OPEN";
  if (filters.status === "CLOSED") return "/complaints?status=CLOSED";
  if (filters.status === "HAPPY_CALLING") return "/complaints?status=HAPPY_CALLING";
  if (filters.status === "CANCELLED") return "/complaints?status=CANCELLED";
  if (filters.status === "PENDING_CLOSURE") return "/complaints?status=PENDING_CLOSURE";
  if (filters.today === "1") return "/complaints?today=1";
  if (filters.penalty === "1") return "/complaints?penalty=1";
  if (filters.video === "pending") return "/complaints?video=pending";
  if (filters.insuranceOld === "1") return "/complaints?insuranceOld=1";
  if (filters.archived === "only") return "/complaints?archived=only";
  return "/complaints?statusGroup=active";
}

export function complaintFilterChips(
  filters: ComplaintFilters,
  names: { states?: Named[]; districts?: Named[]; engineers?: Named[]; categories?: Named[]; products?: Named[]; issues?: Named[] } = {},
) {
  const chips: { key: string; label: string }[] = [];
  const named = (rows: Named[] | undefined, id: string | undefined) => rows?.find((row) => row.id === id)?.name ?? id;
  if (filters.q) chips.push({ key: "q", label: `Search: ${filters.q}` });
  if (filters.stateId) chips.push({ key: "stateId", label: `State: ${named(names.states, filters.stateId)}` });
  if (filters.portal) chips.push({ key: "portal", label: `Portal: ${portalLabel(filters.portal)}` });
  if (filters.sort) chips.push({ key: "sort", label: `Sort: ${SORT_LABEL[filters.sort] ?? filters.sort}` });
  if (filters.districtId) chips.push({ key: "districtId", label: `District: ${named(names.districts, filters.districtId)}` });
  if (filters.engineerId) chips.push({ key: "engineerId", label: `Engineer: ${named(names.engineers, filters.engineerId)}` });
  if (filters.categoryId) chips.push({ key: "categoryId", label: `Category: ${named(names.categories, filters.categoryId)}` });
  if (filters.productId) chips.push({ key: "productId", label: `Product: ${named(names.products, filters.productId)}` });
  if (filters.natureId) chips.push({ key: "natureId", label: `Nature: ${named(names.issues, filters.natureId)}` });
  if (filters.callType) chips.push({ key: "callType", label: `Call type: ${filters.callType}` });
  if (filters.source) chips.push({ key: "source", label: `Source: ${filters.source}` });
  if (filters.hold) chips.push({ key: "hold", label: filters.hold === "1" ? "On hold" : "Not on hold" });
  if (filters.priority) chips.push({ key: "priority", label: `Priority: ${filters.priority}` });
  if (filters.nameReview === "1") chips.push({ key: "nameReview", label: "Name needs review" });
  if (filters.from) chips.push({ key: "from", label: `From: ${filters.from}` });
  if (filters.to) chips.push({ key: "to", label: `To: ${filters.to}` });
  if (filters.serialPending === "1") chips.push({ key: "serialPending", label: "Missing Serial" });
  if (filters.audit === "1") chips.push({ key: "audit", label: "Fraud / Quality Audit" });
  if (filters.archived === "1") chips.push({ key: "archived", label: "Include archived" });
  return chips;
}
