import { describe, expect, it } from "vitest";
import { happyRedFlags, nextHappyAttempt, satisfactionRating } from "../src/lib/happy-calling";
import { capabilities } from "../src/server/auth";

describe("happy calling verification", () => {
  it("flags pump, visit, and money red answers", () => {
    expect(happyRedFlags({ pumpRunning: false, technicianVisited: false, extraMoney: true })).toEqual(["Pump not running", "Never Visited", "Money Demanded"]);
    expect(happyRedFlags({ pumpRunning: true, technicianVisited: true, extraMoney: false })).toEqual([]);
  });

  it("marks a ticket unreachable after 3 failed attempts", () => {
    expect(nextHappyAttempt(0)).toEqual({ attempts: 1, unreachable: false, status: "PENDING" });
    expect(nextHappyAttempt(2)).toEqual({ attempts: 3, unreachable: true, status: "UNREACHABLE" });
  });

  it("maps satisfaction onto the stored rating and keeps call centre assignment blocked", () => {
    expect(satisfactionRating("HAPPY")).toBe(5);
    expect(satisfactionRating("UNHAPPY")).toBe(1);
    expect(capabilities("CALL_CENTRE").happy).toBe(true);
    expect(capabilities("CALL_CENTRE").assign).toBe(false);
    expect(capabilities("STATE_HEAD").happy).toBe(true);
  });
});
