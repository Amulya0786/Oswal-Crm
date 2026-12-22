import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canSelectAllCompanies,
  companySelectionAllowed,
  companyTheme,
  defaultCompanyScope,
  resolveCompanyScope,
} from "../src/lib/company-scope";
import { capabilities } from "../src/server/auth";

const pumps = { id: "pumps", code: "PUMPS", shortName: "Oswal Pumps" };
const solar = { id: "solar", code: "SOLAR", shortName: "Oswal Solar" };

function head() {
  return {
    companyIds: ["pumps", "solar"],
    companies: [pumps, solar],
    caps: capabilities("STATE_HEAD"),
  };
}

describe("company scope", () => {
  it("lets a multi-company state head select All Companies and defaults there", () => {
    const user = head();
    expect(user.caps.allCompanies).toBe(false);
    expect(canSelectAllCompanies(user)).toBe(true);
    expect(defaultCompanyScope(user)).toBe("all");
    expect(resolveCompanyScope(user, undefined)).toBe("all");
    expect(resolveCompanyScope(user, "all")).toBe("all");
    expect(companySelectionAllowed(user, "all")).toBe(true);
    expect(companySelectionAllowed(user, "solar")).toBe(true);
    expect(companySelectionAllowed(user, "other")).toBe(false);
  });

  it("keeps a single-company user on that company and rejects All Companies", () => {
    const user = { companyIds: ["pumps"], companies: [pumps], caps: capabilities("TECHNICIAN") };
    expect(canSelectAllCompanies(user)).toBe(false);
    expect(defaultCompanyScope(user)).toBe("pumps");
    expect(resolveCompanyScope(user, "all")).toBe("pumps");
    expect(resolveCompanyScope(user, "solar")).toBe("pumps");
    expect(companySelectionAllowed(user, "all")).toBe(false);
  });

  it("honours an explicit company cookie without leaving the user's companies", () => {
    const user = head();
    expect(resolveCompanyScope(user, "solar")).toBe("solar");
    expect(resolveCompanyScope(user, "missing")).toBe("all");
  });

  it("resolves pumps, solar, and all themes", () => {
    expect(companyTheme("all", [pumps, solar])).toBe("all");
    expect(companyTheme("pumps", [pumps, solar])).toBe("pumps");
    expect(companyTheme("solar", [pumps, solar])).toBe("solar");
  });

  it("wires login, company switching, and the segmented header", () => {
    const login = readFileSync("src/app/api/auth/login/route.ts", "utf8");
    const totp = readFileSync("src/app/api/auth/totp/route.ts", "utf8");
    const company = readFileSync("src/app/api/company/route.ts", "utf8");
    const shell = readFileSync("src/components/shell.tsx", "utf8");
    const auth = readFileSync("src/server/auth.ts", "utf8");
    expect(login).toContain("defaultCompanyScope(result.user)");
    expect(totp).toContain("defaultCompanyScope(session.user)");
    expect(company).toContain("companySelectionAllowed");
    expect(auth).toContain("resolveCompanyScope(user, cookie)");
    expect(shell).toContain("All Companies");
    expect(shell).toContain("data-company-theme={theme}");
    expect(shell).toContain("company-switcher");
    expect(shell).not.toContain(">All</button>");
  });
});
