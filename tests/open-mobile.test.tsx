import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BookForm } from "../src/components/book-form";
import {
  BOOKING_BLOCKED_MESSAGE,
  BOOKING_BLOCKED_PILL,
  bookingUiGate,
  decideMobileBooking,
  mobileDigits,
  openComplaintMessage,
} from "../src/lib/open-mobile";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
}));

const phone = "9876543210";
const override = {
  acknowledgeDuplicate: true,
  duplicateOverrideReason: "Customer insists",
  force: true,
  override: true,
};

const options = {
  companies: [{ id: "c1", shortName: "Pumps", name: "Oswal Pumps" }],
  brands: [],
  products: [],
  issues: [],
  districts: [],
  states: [],
  categories: [],
  role: "ADMIN",
};

describe("open complaint on the same mobile", () => {
  it("normalises a mobile to its last 10 digits", () => {
    expect(mobileDigits("+91 98765-43210")).toBe(phone);
    expect(mobileDigits("0919876543210")).toBe(phone);
    expect(mobileDigits("09876543210")).toBe(phone);
  });

  it("hard-blocks with 409 even when an override is passed", () => {
    for (const status of ["OPEN", "Open", "Unassigned", "Assigned", "ASSIGNED", "In Progress", "Job on Hold", "Pending", "PENDING", "Reopened", "PENDING_CLOSURE", "REASSIGNED"]) {
      const decision = decideMobileBooking(
        [{ ticketNo: "OPL-260321-014", status, phone: "919876543210" }],
        "+91 98765 43210",
        override,
      );
      expect(decision.status, status).toBe(409);
      if (decision.status !== 409) continue;
      expect(decision.error).toBe(openComplaintMessage("OPL-260321-014"));
      expect(decision.open).toEqual([{ ticketNo: "OPL-260321-014", status }]);
    }
  });

  it("lists every open ticket and ignores a different mobile", () => {
    const decision = decideMobileBooking(
      [
        { ticketNo: "OPL-1", status: "OPEN", phone },
        { ticketNo: "OPL-2", status: "ASSIGNED", phone: `0${phone}` },
        { ticketNo: "OPL-3", status: "OPEN", phone: "9123456780" },
      ],
      phone,
      override,
    );
    expect(decision.status).toBe(409);
    if (decision.status !== 409) return;
    expect(decision.error).toBe(openComplaintMessage("OPL-1, OPL-2"));
  });

  it("allows a new complaint with 201 when every previous one is closed", () => {
    for (const status of ["CLOSED", "Closed", "CLOSED_UNVERIFIED", "Happy Calling Done", "CANCELLED"]) {
      const decision = decideMobileBooking(
        [{ ticketNo: "OPL-OLD", status, phone }],
        phone,
        override,
      );
      expect(decision, status).toEqual({ status: 201 });
    }
    expect(decideMobileBooking([], phone, override)).toEqual({ status: 201 });
  });

  it("checks the open complaint before any override, and create routes answer 201", () => {
    const complaints = readFileSync(new URL("../src/server/complaints.ts", import.meta.url), "utf8");
    const rejectAt = complaints.indexOf("await rejectOpenMobileComplaint(prisma, phone)");
    const overrideAt = complaints.indexOf("if (input.acknowledgeDuplicate && !overrideOk)");
    expect(rejectAt).toBeGreaterThan(0);
    expect(overrideAt).toBeGreaterThan(rejectAt);
    expect(complaints).toContain("await rejectOpenMobileComplaint(tx, phone)");
    const desk = readFileSync(new URL("../src/app/api/desk/[...slug]/route.ts", import.meta.url), "utf8");
    const pub = readFileSync(new URL("../src/app/api/public/[...slug]/route.ts", import.meta.url), "utf8");
    const v1 = readFileSync(new URL("../src/app/api/v1/[...slug]/route.ts", import.meta.url), "utf8");
    expect(desk).toContain("createComplaint(user, await readJson(req)), 201");
    expect(pub).toContain("{ ticketNo: created.ticketNo, id: created.id }, 201");
    expect(v1).toContain(", 201");
  });
});

describe("book complaint screen", () => {
  it("removes Override and disables Log Complaint when an open complaint exists", () => {
    const html = renderToStaticMarkup(createElement(BookForm, {
      options,
      scope: "c1",
      seed: {
        warning: { reason: "Customer insists" },
        openComplaints: [{ ticketNo: "OPL-260321-014", status: "OPEN", bookDate: "2026-12-21T04:00:00.000Z", natureText: "Motor not running" }],
      },
    }));
    expect(html).toContain(BOOKING_BLOCKED_PILL);
    expect(html).toContain(BOOKING_BLOCKED_MESSAGE);
    expect(html).toContain("OPL-260321-014");
    expect(html).toContain("Add Follow-up Note");
    expect(html).toContain("Open Ticket");
    expect(html).not.toContain("Override");
    expect(html).not.toContain("Customer insists");
    expect(html.match(/<button class="btn log-complaint"[^>]*>/)?.[0]).toContain("disabled");
    expect(bookingUiGate(1, "Customer insists")).toMatchObject({ blocked: true, showOverride: false, pill: BOOKING_BLOCKED_PILL });
  });

  it("keeps Log Complaint available when the earlier complaint is closed", () => {
    const html = renderToStaticMarkup(createElement(BookForm, {
      options,
      scope: "c1",
      seed: {
        history: {
          customerId: "cust-1",
          name: "Closed Case",
          complaints: [{ ticketNo: "OPL-OLD", status: "CLOSED", bookDate: "2026-11-01T04:00:00.000Z", technician: null, problem: "Motor" }],
        },
      },
    }));
    expect(html).toContain("Customer 360°");
    expect(html).toContain("OPL-OLD");
    expect(html).toContain("No open duplicate");
    expect(html).not.toContain(BOOKING_BLOCKED_MESSAGE);
    expect(html).not.toContain(BOOKING_BLOCKED_PILL);
    expect(html.match(/<button class="btn log-complaint"[^>]*>/)?.[0] ?? "").not.toContain("disabled");
    expect(bookingUiGate(0, null)).toMatchObject({ blocked: false, pill: "No open duplicate" });
  });

  it("does not offer Override after a closed same-day complaint", () => {
    const html = renderToStaticMarkup(createElement(BookForm, {
      options,
      scope: "c1",
      seed: {
        warning: { reason: "Same-day duplicate of OPL-OLD", open: [] },
        history: {
          customerId: "cust-1",
          name: "Closed Case",
          complaints: [{ ticketNo: "OPL-OLD", status: "CLOSED", bookDate: "2026-12-21T04:00:00.000Z", technician: null, problem: "Motor" }],
        },
      },
    }));
    expect(html).not.toContain("Override");
    expect(html).not.toContain("Previous ticket closed wrongly");
    expect(html.match(/<button class="btn log-complaint"[^>]*>/)?.[0] ?? "").not.toContain("disabled");
  });

  it("uses the serial banner on the companion blocks when the conflict is a serial", async () => {
    const { SERIAL_BLOCKED_MESSAGE } = await import("../src/lib/open-mobile");
    const source = await import("node:fs").then((fs) => fs.readFileSync(new URL("../src/components/book-form.tsx", import.meta.url), "utf8"));
    expect(source).toContain("serialBlock || BOOKING_BLOCKED_MESSAGE");
    expect(source).toContain("{serialBlock || SERIAL_BLOCKED_MESSAGE}");
    expect(SERIAL_BLOCKED_MESSAGE).toContain("serial number");
    expect(SERIAL_BLOCKED_MESSAGE).not.toContain("mobile");
  });
});
