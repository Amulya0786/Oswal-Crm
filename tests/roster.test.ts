import { describe, expect, it } from "vitest";
import { parseRosterRow, ROSTER_COLUMNS, roleFromDesignation } from "../src/lib/roster";

describe("12-column field staff roster", () => {
  it("keeps the Sanjay roster template at 12 columns", () => {
    expect(ROSTER_COLUMNS).toHaveLength(12);
  });

  it("validates a complete roster row and flags a bad mobile", () => {
    const good = parseRosterRow({
      "Full Name": "Sanjay Sharma",
      "Employee Code": "emp-1001",
      Designation: "State Head",
      Mobile: "9811100100",
      Email: "sanjay@oswal.example",
      "Base Pincode": "132001",
      "Coverage States": "Haryana, Punjab",
      "Coverage Districts": "Karnal",
      Portals: "MSEDCL",
      Brands: "Oswal",
      "Reporting Manager": "Admin",
      "Auto Assign": "Yes",
    }, 2);
    expect(good.errors).toEqual([]);
    expect(good.employeeCode).toBe("EMP-1001");
    expect(roleFromDesignation(good.designation)).toBe("STATE_HEAD");
    const bad = parseRosterRow({ "Full Name": "A", "Employee Code": "", Mobile: "123" }, 3);
    expect(bad.errors.length).toBeGreaterThan(0);
  });
});
