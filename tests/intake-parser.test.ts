import { describe, expect, it } from "vitest";
import { canonicalMissingSerial, canonicalPortalNo } from "@/lib/canonical";
import { classifyLookup, parseIntakeMessage } from "@/lib/intake-parser";

describe("intake parser", () => {
  it("extracts mobile, pincode, serial, and portal id from a forwarded message", () => {
    const parsed = parseIntakeMessage("Name: Sample Customer Mobile 9000000002 Pincode 132001 Serial: OSW12345 Portal No MSEDCL-7788");
    expect(parsed.phone).toBe("9000000002");
    expect(parsed.pincode).toBe("132001");
    expect(parsed.serialNo).toBe("OSW12345");
    expect(parsed.portalNo).toBe("MSEDCL-7788");
    expect(parsed.customerName).toContain("Sample Customer");
  });

  it("classifies a universal lookup value", () => {
    expect(classifyLookup("9000000002").kind).toBe("phone");
    expect(classifyLookup("132001").kind).toBe("pincode");
  });
});

describe("canonical complaint fields", () => {
  it("reads legacy portal and serial fields only as fallback", () => {
    expect(canonicalPortalNo({ portalNo: null, msedclRequestNo: "REQ-1", saralId: "S-1" })).toBe("REQ-1");
    expect(canonicalMissingSerial({ missingSerialReason: null, serialUnavailableReason: "STICKER_MISSING" })).toBe("STICKER_MISSING");
  });
});
