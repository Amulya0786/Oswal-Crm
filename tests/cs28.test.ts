import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canSee } from "../src/server/scope";
import { capabilities } from "../src/server/auth";
import { canonicalDistrictName, districtCoverageKey, sameCanonicalDistrict } from "../src/lib/india-post-places";
import { formatDay, formatWhen } from "../src/lib/time";
import type { SessionUser } from "../src/lib/types";

const tech: SessionUser = {
  id: "u-tech",
  name: "Tech",
  email: "tech@oswal.test",
  role: "TECHNICIAN",
  phone: "9811100100",
  isTest: false,
  mustChangePassword: false,
  engineerId: "eng-1",
  companies: [],
  companyIds: ["solar"],
  stateIds: [],
  districtIds: [],
  brandIds: [],
  coveragePortals: [],
  territoryMode: "STATE",
  caps: capabilities("TECHNICIAN"),
};

describe("CS-28", () => {
  it("lets an assigned technician close a ticket from the other company", () => {
    const row = { companyId: "pumps", districtId: "pune", stateId: "mh", engineerId: "eng-1", createdById: "desk", brandId: null };
    expect(canSee(tech, "pumps", row)).toBe(true);
    expect(canSee(tech, "solar", row, { anyAssignedCompany: true })).toBe(true);
    expect(canSee(tech, "pumps", { ...row, engineerId: "eng-2" })).toBe(false);
  });

  it("normalizes remaining India Post district spellings", () => {
    expect(canonicalDistrictName("Maharashtra", "Osmanabad")).toBe("Dharashiv");
    expect(canonicalDistrictName("Haryana", "Charki Dadri")).toBe("Charkhi Dadri");
    expect(sameCanonicalDistrict("Punjab", "SAS Nagar", "S.A.S. Nagar")).toBe(true);
    expect(sameCanonicalDistrict("Maharashtra", "Ahmednagar", "Ahilyanagar")).toBe(true);
  });

  it("creates phone logins for both companies and retries field uploads", () => {
    const roster = readFileSync("src/server/roster.ts", "utf8");
    const auth = readFileSync("src/server/auth.ts", "utf8");
    const field = readFileSync("src/app/field/page.tsx", "utf8");
    const assignment = readFileSync("src/server/assignment.ts", "utf8");
    expect(roster).toContain("@oswal.local");
    expect(roster).toContain('role === "TECHNICIAN"');
    expect(roster).not.toContain("staff.employeeCode || staff.id");
    expect(auth).toContain("TECHNICIAN");
    expect(auth).toContain("@oswal.local");
    expect(field).toContain("Retrying upload");
    expect(field).toContain("attempt <= 3");
    expect(assignment).not.toContain("take: 200");
    expect(assignment).not.toContain("take: 800");
  });

  it("renders Assign Queue in the sidebar and matches coverage by canonical district", () => {
    const shell = readFileSync("src/components/shell.tsx", "utf8");
    const engineers = readFileSync("src/app/(desk)/engineers/page.tsx", "utf8");
    expect(shell).toContain('href="/assign"');
    expect(shell).toContain("Assign Queue");
    expect(shell).toContain("user.caps.assign");
    expect(engineers).toContain("districtCoverageKey");
    expect(engineers).not.toContain("covered.has(row.districtId)");
    expect(districtCoverageKey("Maharashtra", "Osmanabad")).toBe(districtCoverageKey("Maharashtra", "Dharashiv"));
    expect(sameCanonicalDistrict("Maharashtra", "Osmanabad", "Dharashiv")).toBe(true);
  });

  it("formats security timestamps with stable ASCII text", () => {
    const stamp = formatWhen("2026-12-21T20:00:00.000Z");
    expect(stamp).toBe("22 Dec 2026, 01:30 am");
    expect(stamp).not.toMatch(/[\u00a0\u202f]/);
    expect(formatDay("2026-12-22T05:30:00.000Z")).toBe("22/12/2026");
    const security = readFileSync("src/app/(desk)/security/page.tsx", "utf8");
    expect(security).toContain("formatWhen");
    expect(security).not.toContain("toLocaleString");
  });
});
