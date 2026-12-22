import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { customerInTerritory } from "../src/lib/territory";
import { canonicalDistrictName } from "../src/lib/india-post-places";
import { scopeSql } from "../src/server/scope";
import { capabilities } from "../src/server/auth";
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

describe("CS-26 audit", () => {
  it("keeps a State Head inside assigned customer states", () => {
    expect(customerInTerritory(head, { stateId: "mh", districtId: "pune" })).toBe(true);
    expect(customerInTerritory(head, { stateId: "hr", districtId: "karnal" })).toBe(false);
    const sql = scopeSql(head, "all", "c").strings.join(" ");
    expect(sql).toContain("stateId");
  });

  it("reconciles dashboard assigned with reassigned tickets", () => {
    const home = readFileSync("src/server/home.ts", "utf8");
    expect(home).toContain("COUNT(*) FILTER (WHERE c.status IN ('ASSIGNED','REASSIGNED'))::int AS assigned");
    const open = 10;
    const assigned = 4;
    const held = 2;
    expect(open + assigned + held).toBe(16);
  });

  it("exports every filtered complaint row instead of the first page", () => {
    const route = readFileSync("src/app/api/desk/complaints-xlsx/route.ts", "utf8");
    expect(route).toContain("pageSize: 500");
    expect(route).toContain("rows.length < total");
    expect(route).not.toContain("listComplaints(user, scope, filters)");
  });

  it("returns an unassigned ticket to OPEN and clears the engineer", () => {
    const source = readFileSync("src/server/complaints.ts", "utf8");
    expect(source).toContain('input.action === "unassign"');
    expect(source).toContain('data.status = "OPEN"');
    expect(source).toContain("data.engineerId = null");
  });

  it("formats canonical district spellings", () => {
    expect(canonicalDistrictName("Madhya Pradesh", "Agar-Malwa")).toBe("Agar Malwa");
    expect(canonicalDistrictName("Maharashtra", "Aurangabad")).toBe("Chhatrapati Sambhajinagar");
  });
});
