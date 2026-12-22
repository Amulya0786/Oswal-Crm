import { describe, expect, it } from "vitest";
import { classifyLookup } from "../src/lib/intake-parser";
import {
  bookCardChecks,
  canAssignOnDesk,
  canUseWhatsApp,
  companyForCategory,
  issuesForCallType,
  productFitsCategory,
  productsForBooking,
  serialConflictBanner,
  serialRequiredFor,
  shouldSuggestDistrictPincodes,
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
    const mixed = [...issues, { id: "6", name: "App not working,Others" }, { id: "7", name: "Pumpset Theft" }, { id: "8", name: "Pipe Damaged" }];
    expect(issuesForCallType(mixed, "BREAKDOWN").map((row) => row.name)).toEqual(["No water", "Motor burnt", "Other", "Pumpset Theft", "Pipe Damaged"]);
    expect(issuesForCallType(mixed, "BREAKDOWN", "app not").map((row) => row.name)).toEqual(["App not working,Others"]);
    expect(issuesForCallType(mixed, "INSURANCE").map((row) => row.name)).toContain("Pumpset Theft");
    expect(issuesForCallType(mixed, "INSTALLATION").map((row) => row.name)).toContain("Pipe Damaged");
    const more = [...mixed, { id: "9", name: "Head Selection Issue" }, { id: "10", name: "Solar Module Damage" }, { id: "11", name: "Controller Stolen" }, { id: "12", name: "Wire Theft" }, { id: "13", name: "Module/Panel Theft" }];
    expect(issuesForCallType(more, "INSTALLATION").map((row) => row.name)).toContain("Head Selection Issue");
    expect(issuesForCallType(more, "INSURANCE").map((row) => row.name)).toEqual(expect.arrayContaining(["Solar Module Damage", "Controller Stolen", "Wire Theft", "Module/Panel Theft"]));
    expect(issuesForCallType([...more, { id: "14", name: "Module Burnt" }], "INSURANCE").map((row) => row.name)).toContain("Module Burnt");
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

  it("keeps Card 2 and the live summary on the same required count", () => {
    const checks = bookCardChecks({
      phone: "9812345678",
      customerName: "Ramesh Kumar",
      stateId: "st",
      districtId: "di",
      categoryId: "solar",
      productId: "",
      callType: "BREAKDOWN",
      natureId: "fault",
      serial: "",
      serialUnavailable: false,
      serialReason: "STICKER_MISSING",
      portal: "",
      portalNo: "",
      saralId: "",
      remarks: "",
      remarksNeeded: false,
    });
    expect(checks.card2Left).toBe(2);
    expect(checks.ready).toBe(false);
    expect(checks.filled).toBe(checks.total - checks.card1Left - checks.card2Left - checks.card3Left);
  });

  it("shows an unlinked Solar Submersible Pump under the Solar category", () => {
    expect(productFitsCategory(
      { name: "Solar Submersible Pump", categoryId: "submersible", companyId: "pumps" },
      { id: "solar", name: "Solar" },
      "pumps",
    )).toBe(true);
    expect(productFitsCategory(
      { name: "Solar pump 5 HP", categoryId: "solar-pump", companyId: "pumps" },
      { id: "insurance", name: "Insurance" },
      "pumps",
    )).toBe(true);
  });

  it("switches company when Insurance belongs to Oswal Solar", () => {
    const company = companyForCategory(
      { name: "Insurance", companyCode: "SOLAR" },
      [{ id: "pumps", code: "PUMPS", shortName: "Oswal Pumps" }, { id: "solar", code: "SOLAR", shortName: "Oswal Solar" }],
    );
    expect(company?.id).toBe("solar");
  });

  it("asks for district pincodes as soon as State and District are set and Pincode is blank", () => {
    expect(shouldSuggestDistrictPincodes("st", "di", "")).toBe(true);
    expect(shouldSuggestDistrictPincodes("st", "di", "152123")).toBe(false);
    expect(shouldSuggestDistrictPincodes("", "di", "")).toBe(false);
  });

  it("lists Mobile Application, Insurance solar models, and Domestic induction motors", () => {
    const rows = [
      { id: "app", name: "Oswal Mobile App / IoT Controller", categoryId: "mobile", companyId: "pumps" },
      { id: "rms", name: "Solar RMS / Mobile App", categoryId: "mobile", companyId: "pumps" },
      { id: "panel", name: "Solar- Module/Panel", categoryId: "solar", companyId: "pumps" },
      { id: "sub", name: "Solar Submersible Pump", categoryId: "solar", companyId: "pumps" },
      { id: "mono", name: "Solar- Mono Block/Surface", categoryId: "solar", companyId: "pumps" },
      { id: "ctrl", name: "Solar- Controller", categoryId: "solar", companyId: "pumps" },
      { id: "struct", name: "Solar Structure", categoryId: "solar", companyId: "pumps" },
      { id: "inv", name: "Inverter 3 kW", categoryId: "inverter", companyId: "solar" },
      { id: "motor", name: "Induction Motors", categoryId: "domestic", companyId: "pumps" },
    ];
    expect(productsForBooking(rows, { id: "mobile", name: "Mobile Application" }, "pumps").map((row) => row.name)).toEqual([
      "Oswal Mobile App / IoT Controller",
      "Solar RMS / Mobile App",
    ]);
    const insurance = productsForBooking(rows, { id: "insurance", name: "Insurance" }, "solar").map((row) => row.name);
    expect(insurance).toEqual(expect.arrayContaining([
      "Solar- Module/Panel",
      "Solar Submersible Pump",
      "Solar- Mono Block/Surface",
      "Solar- Controller",
      "Solar Structure",
      "Inverter 3 kW",
    ]));
    expect(productsForBooking(rows, { id: "domestic", name: "Domestic" }, "pumps").map((row) => row.name)).toContain("Induction Motors");
    expect(productsForBooking(rows, { id: "install", name: "Installation" }, "pumps").map((row) => row.name)).toContain("Induction Motors");
    expect(productsForBooking([], { id: "mobile", name: "Mobile Application" }, "pumps")).toEqual([]);
    expect(productsForBooking(rows, { id: "empty", name: "Unknown category" }, "pumps").length).toBeGreaterThan(0);
  });

  it("names a serial conflict without calling it a mobile duplicate", () => {
    const banner = serialConflictBanner("Open ticket OPL-9 already matches (same serial).", [{ ticketNo: "OPL-9", basis: "same serial" }]);
    expect(banner).toBe("Booking blocked: open complaint OPL-9 already exists for this serial number.");
    expect(banner).not.toContain("mobile");
  });
});
