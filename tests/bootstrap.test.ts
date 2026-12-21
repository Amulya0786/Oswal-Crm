import { describe, expect, it } from "vitest";
import { DEFAULT_SLA_HOURS } from "../src/lib/labels";
import { DEFAULT_PROOF } from "../src/lib/phase3";
import { COMPANIES, PROOF_DEFAULT, SLA_HOURS, TEMPORARY_ADMIN_LOGIN, TEMPORARY_ADMIN_PASSWORD, adminBootstrapError, newPasswordError } from "../scripts/bootstrap-rules.mjs";

describe("production bootstrap", () => {
  it("keeps the two real companies and the SLA hours used by the desk", () => {
    expect(COMPANIES.map((row) => row.code)).toEqual(["PUMPS", "SOLAR"]);
    expect(SLA_HOURS).toEqual(DEFAULT_SLA_HOURS);
    expect(PROOF_DEFAULT).toEqual(DEFAULT_PROOF);
  });

  it("asks for an admin only when the database has no users", () => {
    expect(adminBootstrapError(0, "", "long-enough")).toBe("Set ADMIN_EMAIL before the first start");
    expect(adminBootstrapError(0, "owner@oswalpumps.com", "short")).toBe("Use at least 10 characters");
    expect(adminBootstrapError(0, "owner@oswalpumps.com", "a-real-password")).toBeNull();
    expect(adminBootstrapError(3, "", "")).toBeNull();
  });

  it("keeps the temporary Admin seed outside the normal password rule", () => {
    expect(TEMPORARY_ADMIN_LOGIN).toBe("admin");
    expect(TEMPORARY_ADMIN_PASSWORD).toBe("Admin");
    expect(newPasswordError(TEMPORARY_ADMIN_PASSWORD, false)).toBe("Use at least 10 characters");
  });

  it("rejects a short or unchanged password", () => {
    expect(newPasswordError("tiny", false)).toBe("Use at least 10 characters");
    expect(newPasswordError("too-short", false)).toBe("Use at least 10 characters");
    expect(newPasswordError("a-real-password", true)).toBe("Choose a different password");
    expect(newPasswordError("a-real-password", false)).toBeNull();
  });
});
