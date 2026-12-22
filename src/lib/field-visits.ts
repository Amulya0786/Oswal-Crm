import { canonicalDistrictName } from "@/lib/india-post-places";

export type FieldVisit = {
  id: string;
  ticketNo: string;
  customerName: string;
  phone: string;
  address?: string | null;
  districtName?: string | null;
  stateName?: string | null;
  areaName?: string | null;
  pincode?: string | null;
  status: string;
  productDetails?: string | null;
  serialPending?: boolean;
  lat?: number | null;
  lng?: number | null;
  slaDueAt?: string | Date | null;
  natureText?: string | null;
  portal?: string | null;
  customerId?: string | null;
};

export type DistrictGroup = {
  district: string;
  openCount: number;
  slaBreaches: number;
  visits: FieldVisit[];
};

export function groupVisitsByDistrict(visits: FieldVisit[], now = new Date()): DistrictGroup[] {
  const groups = new Map<string, FieldVisit[]>();
  for (const visit of visits) {
    const district = canonicalDistrictName(visit.stateName, visit.districtName) || visit.districtName?.trim() || "District not set";
    const list = groups.get(district) ?? [];
    list.push(visit);
    groups.set(district, list);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([district, rows]) => ({
      district,
      openCount: rows.length,
      slaBreaches: rows.filter((row) => row.slaDueAt && new Date(row.slaDueAt).getTime() < now.getTime()).length,
      visits: rows,
    }));
}

export function mapsDirectionsUrl(visit: Pick<FieldVisit, "address" | "districtName" | "areaName" | "pincode" | "lat" | "lng">) {
  if (visit.lat != null && visit.lng != null) return `https://maps.google.com/?q=${visit.lat},${visit.lng}`;
  const query = [visit.address, visit.areaName, visit.districtName, visit.pincode].filter(Boolean).join(", ");
  return `https://maps.google.com/?q=${encodeURIComponent(query || "India")}`;
}

export function nativeMapsUrl(visit: Pick<FieldVisit, "address" | "districtName" | "areaName" | "pincode" | "lat" | "lng">, platform: "android" | "ios" | "web" = "web") {
  const web = mapsDirectionsUrl(visit);
  if (platform === "android") {
    if (visit.lat != null && visit.lng != null) return `geo:${visit.lat},${visit.lng}?q=${visit.lat},${visit.lng}`;
    return `geo:0,0?q=${encodeURIComponent([visit.address, visit.districtName, visit.pincode].filter(Boolean).join(", "))}`;
  }
  if (platform === "ios") {
    if (visit.lat != null && visit.lng != null) return `maps://?daddr=${visit.lat},${visit.lng}`;
    return `maps://?q=${encodeURIComponent([visit.address, visit.districtName, visit.pincode].filter(Boolean).join(", "))}`;
  }
  return web;
}

export const FIELD_FORBIDDEN = ["Attendance", "Leave management", "Expenses", "punch-in", "punch-out", "TA-DA", "live tracking"] as const;
