import { describe, expect, it } from "vitest";
import { classifyLookup } from "../src/lib/intake-parser";
import {
  canAssignOnDesk,
  canUseWhatsApp,
  issuesForCallType,
  serialRequiredFor,
  tidyCode,
  tidyMobileInput,
} from "../src/lib/book-hygiene";
import { capabilities } from "../src/server/auth";

const issues = [
  { id: "1", name: "No water" },
  { id: "2", name: "Installation pending" },
  { id: "3", name: "Motor burnt" },
  { id: "4", name: "Other" },
  { id: "5", name: "Scheme inspection" },
];

describe("book hygiene", () => {
  it("strips +91, leading zero, spaces, and dashes from a pasted mobile", () => {
    expect(tidyMobileInput("+91 98123-45678")).toBe("9812345678");
    expect(tidyMobileInput("09812345678")).toBe("9812345678");
    expect(classifyLookup("+91 98123-45678")).toEqual({ kind: "phone", value: "9812345678" });
  });

  it("trims and uppercases serial, portal, and Saral values", () => {
    expect(tidyCode("  ab-12 ")).toBe("AB-12");
  });

  it("filters issues by complaint type and keeps Other", () => {
    expect(issuesForCallType(issues, "INSTALLATION").map((row) => row.name)).toEqual(["Installation pending", "Other"]);
    expect(issuesForCallType(issues, "INSURANCE").map((row) => row.name)).toEqual(["Motor burnt", "Other"]);
    expect(issuesForCallType(issues, "BREAKDOWN").map((row) => row.name)).toEqual(["No water", "Motor burnt", "Other"]);
  });

  it("requires a serial for breakdown and insurance only", () => {
    expect(serialRequiredFor("BREAKDOWN")).toBe(true);
    expect(serialRequiredFor("INSURANCE")).toBe(true);
    expect(serialRequiredFor("INSTALLATION")).toBe(false);
  });

  it("keeps assignment and WhatsApp away from the call centre", () => {
    expect(capabilities("CALL_CENTRE").assign).toBe(false);
    expect(canAssignOnDesk("CALL_CENTRE")).toBe(false);
    expect(canAssignOnDesk("ADMIN")).toBe(true);
    expect(canAssignOnDesk("STATE_HEAD")).toBe(true);
    expect(canAssignOnDesk("AREA_MANAGER")).toBe(true);
    expect(canUseWhatsApp("CALL_CENTRE")).toBe(false);
    expect(canUseWhatsApp("ADMIN")).toBe(true);
  });
});
