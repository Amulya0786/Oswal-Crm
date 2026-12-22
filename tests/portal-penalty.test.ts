import { describe, expect, it } from "vitest";
import { assessPortalPenalty, DEFAULT_PORTAL_RULES } from "@/lib/portal-penalty";
import { missingPortalProof, portalMismatch } from "@/lib/portal-reconcile";
import { ageingRowOk, portalAgeBucket } from "@/lib/ageing-sheet";

const book = new Date("2026-12-01T06:00:00Z");

describe("portal penalty", () => {
  it("counts grace, approaching SLA, and rupees after the grace period", () => {
    const early = assessPortalPenalty({ portal: "MSEDCL", stateName: "Maharashtra", status: "OPEN", bookDate: book, now: new Date("2026-12-02T06:00:00Z"), rules: DEFAULT_PORTAL_RULES });
    expect(early?.penaltyRupees).toBe(0);
    expect(early?.approaching).toBe(false);
    const late = assessPortalPenalty({ portal: "HAREDA", stateName: "Haryana", status: "ASSIGNED", bookDate: book, now: new Date("2026-12-10T06:00:00Z"), rules: DEFAULT_PORTAL_RULES });
    expect(late?.overdue).toBe(true);
    expect(late?.penaltyRunning).toBe(true);
    expect(late?.penaltyRupees).toBe(700);
    expect(late?.badges.some((badge) => badge.includes("₹700"))).toBe(true);
  });

  it("uses the Rajasthan PM-KUSUM rule and skips a direct ticket", () => {
    const kusum = assessPortalPenalty({ portal: "PM_KUSUM", stateName: "Rajasthan", status: "PENDING", bookDate: book, now: new Date("2026-12-06T06:00:00Z"), rules: DEFAULT_PORTAL_RULES });
    expect(kusum?.approaching).toBe(true);
    expect(assessPortalPenalty({ portal: "NONE", stateName: "Haryana", status: "OPEN", bookDate: book, rules: DEFAULT_PORTAL_RULES })).toBeNull();
  });
});

describe("portal reconciliation", () => {
  it("flags an internal close that the portal has not closed", () => {
    expect(portalMismatch({ portal: "MEDA", status: "CLOSED", portalStatus: "Assigned" })).toBe(true);
    expect(portalMismatch({ portal: "MEDA", status: "CLOSED", portalStatus: "Closed" })).toBe(false);
    expect(portalMismatch({ portal: "NONE", status: "CLOSED", portalStatus: null })).toBe(false);
  });

  it("names the missing site video and signed JCR", () => {
    expect(missingPortalProof(["SITE"])).toEqual(["site video", "signed JCR"]);
    expect(missingPortalProof(["SITE_VIDEO", "JCR"])).toEqual([]);
  });
});

describe("ageing sheet math", () => {
  it("keeps both bucket sets equal to the pending total", () => {
    expect(portalAgeBucket(new Date("2026-12-20T06:00:00Z"), new Date("2026-12-21T06:00:00Z"))).toBe("0–3");
    expect(ageingRowOk({ b07: 2, b815: 1, b1630: 1, b30: 1, p03: 1, p47: 1, p8: 3, total: 5, closed: 4 })).toBe(true);
    expect(ageingRowOk({ b07: 2, b815: 1, b1630: 1, b30: 1, p03: 1, p47: 1, p8: 3, total: 6, closed: 0 })).toBe(false);
  });
});
