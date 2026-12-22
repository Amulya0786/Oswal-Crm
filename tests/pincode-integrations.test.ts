import { describe, expect, it } from "vitest";
import { lookupBundled, parsePostalPayload, reverseLookup } from "@/lib/pincode-index";
import { fetchLivePincode, lookupPincode, preferPincodeHit } from "@/server/pincode";
import { reportError } from "@/server/monitor";
import { prisma } from "@/server/db";
import { POST as whatsappPost } from "@/app/api/webhooks/whatsapp/route";
import { POST as telephonyPost } from "@/app/api/webhooks/telephony/route";

describe("India Post pincode directory", () => {
  it("resolves 132001 to Haryana and Karnal", () => {
    const hit = lookupBundled("132001");
    expect(hit?.state).toBe("Haryana");
    expect(hit?.district).toBe("Karnal");
  });

  it("resolves 431401 to Maharashtra and Parbhani", () => {
    const hit = lookupBundled("431401");
    expect(hit?.state).toBe("Maharashtra");
    expect(hit?.district).toBe("Parbhani");
  });

  it("reverse looks up Karnal pincodes", () => {
    const rows = reverseLookup("Haryana", "Karnal", 5);
    expect(rows.some((row) => row.code === "132001")).toBe(true);
  });

  it("parses the live postal payload", () => {
    const hit = parsePostalPayload("999991", [{ Status: "Success", PostOffice: [{ Name: "Test SO", State: "Haryana", District: "Karnal", Block: "Karnal" }] }]);
    expect(hit?.district).toBe("Karnal");
    expect(hit?.source).toBe("live");
  });

  it("uses the live fallback when the bundled index misses", async () => {
    const fetcher = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("999992")) {
        return new Response(JSON.stringify([{ Status: "Success", PostOffice: [{ Name: "Live SO", State: "Goa", District: "North Goa", Block: "Tiswadi" }] }]), { status: 200 });
      }
      return new Response("missing", { status: 404 });
    }) as typeof fetch;
    const hit = await fetchLivePincode("999992", fetcher);
    expect(hit?.state).toBe("Goa");
    const bundled = await lookupPincode("132001", fetcher);
    expect(bundled?.district).toBe("Karnal");
  });

  it("prefers the India Post database row over a stale bundled district", () => {
    const database = { code: "152123", state: "Punjab", district: "Fazilka", taluka: "Fazilka", offices: [], source: "database" as const };
    const bundled = { code: "152123", state: "Punjab", district: "Ferozepur", taluka: "Ferozepur", offices: [], source: "directory" as const };
    expect(preferPincodeHit(database, null, bundled)?.district).toBe("Fazilka");
    expect(preferPincodeHit(null, { ...database, source: "live" }, bundled)?.source).toBe("live");
  });
});

describe("WhatsApp and telephony webhooks", () => {
  it("logs an inbound WhatsApp photo onto the matching complaint", async () => {
    if (!process.env.DATABASE_URL) return;
    const complaint = await prisma.complaint.findFirst({ orderBy: { bookDate: "desc" }, select: { id: true, phone: true } });
    if (!complaint) return;
    const response = await whatsappPost(new Request("http://local/api/webhooks/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: complaint.phone, type: "image", image: { caption: "Site photo" } }] } }] }] }),
    }));
    expect(response.status).toBe(200);
    const event = await prisma.complaintEvent.findFirst({ where: { complaintId: complaint.id, type: "WHATSAPP" }, orderBy: { at: "desc" } });
    expect(event?.message).toContain("Inbound image");
  });

  it("logs a telephony recording onto the matching complaint", async () => {
    if (!process.env.DATABASE_URL) return;
    const complaint = await prisma.complaint.findFirst({ orderBy: { bookDate: "desc" }, select: { id: true, phone: true, ticketNo: true } });
    if (!complaint) return;
    const response = await telephonyPost(new Request("http://local/api/webhooks/telephony", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: complaint.phone, recordingUrl: "https://recordings.example/call.mp3", direction: "inbound" }),
    }));
    const body = await response.json();
    expect(body.matched).toBe(true);
    const event = await prisma.complaintEvent.findFirst({ where: { complaintId: complaint.id, type: "CALL" }, orderBy: { at: "desc" } });
    expect(event?.message).toContain("recording");
  });
});

describe("Sentry no-op", () => {
  it("does nothing when SENTRY_DSN is unset", async () => {
    const previous = process.env.SENTRY_DSN;
    delete process.env.SENTRY_DSN;
    await expect(reportError(new Error("should stay quiet"), "test")).resolves.toBeUndefined();
    if (previous) process.env.SENTRY_DSN = previous;
  });
});
