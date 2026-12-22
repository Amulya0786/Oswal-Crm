import { describe, expect, it } from "vitest";
import { fraudReasons } from "@/lib/fraud-guard";
import { formatBytes, gpsLabel, istStamp, stampLines, videoBudgetBytes } from "@/lib/site-stamp";

describe("site stamp", () => {
  it("labels missing GPS instead of inventing coordinates", () => {
    expect(gpsLabel(null, null)).toBe("GPS unavailable");
    expect(stampLines({ ticketNo: "OPL-SAMPLE-1", place: "Karnal", lat: null, lng: null, gpsAvailable: false, capturedAt: "21/12/2026, 18:00:00 IST" })).toContain("GPS unavailable");
  });

  it("formats capture time in India Standard Time", () => {
    expect(istStamp(new Date("2026-12-21T12:30:00Z"))).toContain("IST");
    expect(istStamp(new Date("2026-12-21T12:30:00Z"))).toContain("18:00:00");
  });

  it("keeps the rural video budget under 8 MB", () => {
    expect(videoBudgetBytes()).toBe(8_000_000);
    expect(formatBytes(450_000)).toContain("KB");
  });
});

describe("closure fraud guard", () => {
  it("flags a closure within 10 minutes and no site visit", () => {
    const reasons = fraudReasons({
      assignedAt: "2026-12-21T10:00:00Z",
      closedAt: "2026-12-21T10:06:00Z",
      arrived: false,
    });
    expect(reasons[0]).toContain("10 minutes");
  });

  it("flags a far GPS closure and a repeat serial", () => {
    const reasons = fraudReasons({ gpsFar: true, closeDistanceKm: 40, serialCount: 3 });
    expect(reasons).toContain("Closure GPS is far from the registered site");
    expect(reasons).toContain("Same serial or pump batch has 3 or more complaints");
  });
});
