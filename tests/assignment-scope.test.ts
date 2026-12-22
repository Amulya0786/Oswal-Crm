import { describe, expect, it } from "vitest";
import { canSee } from "../src/server/scope";
import { capabilities } from "../src/server/auth";
import { engineerAllowedForComplaint, orderTechnicians } from "../src/lib/technician-picker";
import { groupBalancePlan, planDistrictBalance } from "../src/lib/auto-balance-plan";
import { canonicalDistrictName, sameCanonicalDistrict } from "../src/lib/india-post-places";
import { groupVisitsByDistrict } from "../src/lib/field-visits";
import type { SessionUser } from "../src/lib/types";

const head: SessionUser = {
  id: "u1",
  name: "Head",
  email: "head@oswal.test",
  role: "STATE_HEAD",
  phone: null,
  isTest: false,
  mustChangePassword: false,
  engineerId: null,
  companies: [],
  companyIds: ["pumps", "solar"],
  stateIds: ["mh"],
  districtIds: [],
  brandIds: [],
  coveragePortals: [],
  territoryMode: "STATE",
  caps: capabilities("STATE_HEAD"),
};

const ticket = {
  companyId: "solar",
  districtId: "pune",
  stateId: "mh",
  engineerId: null,
  createdById: "someone",
  brandId: null,
};

describe("state head assignment", () => {
  it("opens a complaint from either assigned company even when the header is filtered", () => {
    expect(canSee(head, "pumps", ticket)).toBe(false);
    expect(canSee(head, "pumps", ticket, { anyAssignedCompany: true })).toBe(true);
    expect(canSee(head, "pumps", { ...ticket, companyId: "other" }, { anyAssignedCompany: true })).toBe(false);
  });

  it("allows a same-state technician from the other assigned company", () => {
    expect(engineerAllowedForComplaint(head, { stateId: "mh" }, { active: true, companyId: "pumps", stateId: "mh" })).toBe(true);
    expect(engineerAllowedForComplaint(head, { stateId: "mh" }, { active: true, companyId: "pumps", stateId: "hr" })).toBe(false);
    expect(engineerAllowedForComplaint(head, { stateId: "mh" }, { active: true, companyId: "other", stateId: "mh" })).toBe(false);
  });

  it("pins same-district technicians first and keeps workload counts", () => {
    const ordered = orderTechnicians([
      { id: "far", name: "Zara", stateId: "mh", districtId: "nashik", districtName: "Nashik", openCount: 1 },
      { id: "near", name: "Asha", stateId: "mh", districtId: "pune", districtName: "Pune", openCount: 6 },
      { id: "other", name: "Ravi", stateId: "hr", districtId: "karnal", districtName: "Karnal", openCount: 0 },
    ], { stateId: "mh", districtId: "pune", districtName: "Pune", stateName: "Maharashtra" });
    expect(ordered.map((row) => row.id)).toEqual(["near", "far"]);
    expect(ordered[0]).toMatchObject({ sameDistrict: true, openCount: 6 });
  });

  it("builds an auto-balance preview grouped by district and technician", () => {
    const plan = planDistrictBalance(
      [{ id: "1", ticketNo: "OPL-1", districtId: "pune", districtName: "Pune", stateId: "mh" }],
      [{ id: "e1", name: "Asha", districtId: "pune", stateId: "mh", coveredDistrictIds: [], openCount: 4 }],
    );
    expect(groupBalancePlan(plan)[0]).toMatchObject({ district: "Pune", engineer: "Asha", openCount: 4, tickets: ["OPL-1"] });
  });

  it("normalizes India Post district aliases before grouping", () => {
    expect(canonicalDistrictName("Maharashtra", "Ahmednagar")).toBe("Ahilyanagar");
    expect(canonicalDistrictName("Maharashtra", "Ahmadnagar")).toBe("Ahilyanagar");
    expect(canonicalDistrictName("Maharashtra", "Aurangabad")).toBe("Chhatrapati Sambhajinagar");
    expect(sameCanonicalDistrict("Maharashtra", "Aurangabad", "Chhatrapati Sambhajinagar")).toBe(true);
    expect(canonicalDistrictName("Bihar", "Aurangabad")).toBe("Aurangabad");
    const groups = groupVisitsByDistrict([
      { id: "1", ticketNo: "OPL-1", customerName: "A", phone: "9000000001", stateName: "Maharashtra", districtName: "Aurangabad", status: "ASSIGNED" },
      { id: "2", ticketNo: "OPL-2", customerName: "B", phone: "9000000002", stateName: "Maharashtra", districtName: "Chhatrapati Sambhajinagar", status: "ASSIGNED" },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.district).toBe("Chhatrapati Sambhajinagar");
  });
});
