import { canonicalDistrictName, sameCanonicalDistrict } from "@/lib/india-post-places";

export type TechnicianOption = {
  id: string;
  name: string;
  stateId: string | null;
  districtId: string | null;
  districtName: string | null;
  stateName?: string | null;
  openCount: number;
};

export function techniciansForState(engineers: TechnicianOption[], stateId: string | null | undefined, stateIds?: Array<string | null | undefined>) {
  const allowed = (stateIds?.length ? stateIds : [stateId]).filter((id): id is string => Boolean(id));
  if (!allowed.length) return [];
  return engineers.filter((engineer) => engineer.stateId && allowed.includes(engineer.stateId));
}

export function orderTechnicians(
  engineers: TechnicianOption[],
  complaint: { stateId?: string | null; stateIds?: string[]; districtId?: string | null; districtName?: string | null; stateName?: string | null },
  query = "",
) {
  const needle = query.trim().toLowerCase();
  const scoped = techniciansForState(engineers, complaint.stateId, complaint.stateIds);
  const matched = scoped.filter((engineer) => {
    if (!needle) return true;
    const district = canonicalDistrictName(complaint.stateName ?? engineer.stateName, engineer.districtName);
    return engineer.name.toLowerCase().includes(needle) || district.toLowerCase().includes(needle) || (engineer.districtName ?? "").toLowerCase().includes(needle);
  });
  return matched
    .map((engineer) => ({
      ...engineer,
      districtName: canonicalDistrictName(complaint.stateName ?? engineer.stateName, engineer.districtName) || engineer.districtName,
      sameDistrict: Boolean(
        (complaint.districtId && engineer.districtId === complaint.districtId)
        || sameCanonicalDistrict(complaint.stateName ?? engineer.stateName, complaint.districtName, engineer.districtName),
      ),
    }))
    .sort((left, right) => Number(right.sameDistrict) - Number(left.sameDistrict) || left.openCount - right.openCount || left.name.localeCompare(right.name));
}

export function engineerAllowedForComplaint(
  user: { role: string; companyIds: string[] },
  complaint: { stateId: string | null },
  engineer: { active: boolean; companyId: string; stateId: string | null } | null,
) {
  if (!engineer?.active) return false;
  if (user.role !== "ADMIN" && !user.companyIds.includes(engineer.companyId)) return false;
  if (complaint.stateId && engineer.stateId !== complaint.stateId) return false;
  return true;
}
