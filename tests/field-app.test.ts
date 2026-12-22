import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIELD_FORBIDDEN, groupVisitsByDistrict, mapsDirectionsUrl, nativeMapsUrl } from "../src/lib/field-visits";
import { queuedUpdates } from "../src/lib/field-offline";

describe("field visits", () => {
  it("groups open visits by district with counts and SLA badges", () => {
    const groups = groupVisitsByDistrict([
      { id: "1", ticketNo: "OPL-1", customerName: "A", phone: "9000000001", districtName: "Karnal", status: "ASSIGNED", slaDueAt: "2020-01-01T00:00:00.000Z" },
      { id: "2", ticketNo: "OPL-2", customerName: "B", phone: "9000000002", districtName: "Ambala", status: "ASSIGNED", slaDueAt: "2099-01-01T00:00:00.000Z" },
      { id: "3", ticketNo: "OPL-3", customerName: "C", phone: "9000000003", districtName: "Karnal", status: "PENDING" },
    ], new Date("2026-12-22T00:00:00.000Z"));
    expect(groups.map((group) => group.district)).toEqual(["Ambala", "Karnal"]);
    expect(groups[1]).toMatchObject({ district: "Karnal", openCount: 2, slaBreaches: 1 });
  });

  it("builds call-free map links without a tracking map", () => {
    const visit = { address: "Farm", districtName: "Karnal", pincode: "132001", lat: 29.68, lng: 76.99 };
    expect(mapsDirectionsUrl(visit)).toContain("maps.google.com/?q=29.68,76.99");
    expect(nativeMapsUrl(visit, "android")).toContain("geo:29.68,76.99");
    expect(nativeMapsUrl(visit, "ios")).toContain("maps://");
  });

  it("keeps map tracking, attendance, leave, and expenses out of the field app", () => {
    const page = readFileSync(new URL("../src/app/field/page.tsx", import.meta.url), "utf8");
    const mobile = readFileSync(new URL("../mobile/capacitor.config.ts", import.meta.url), "utf8");
    for (const word of FIELD_FORBIDDEN) {
      expect(page, word).not.toContain(word);
      expect(mobile, word).not.toContain(word);
    }
    expect(page).toContain("My Visits");
    expect(page).toContain("groupVisitsByDistrict");
    expect(typeof queuedUpdates).toBe("function");
  });
});
