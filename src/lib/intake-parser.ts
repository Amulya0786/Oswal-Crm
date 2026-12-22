export type IntakeParse = {
  phone: string;
  customerName: string;
  pincode: string;
  serialNo: string;
  portalNo: string;
  saralId: string;
};

export function parseIntakeMessage(text: string): IntakeParse {
  const phone = text.match(/(?:\+91[\s-]?)?([6-9]\d{9})/)?.[1] ?? "";
  const pincode = text.match(/\b([1-9]\d{5})\b/)?.[1] ?? "";
  const serialNo = text.match(/\b(?:serial|sr\.?\s*no\.?|pump\s*no\.?)[:\s-]*([A-Z0-9-]{4,})/i)?.[1] ?? "";
  const portalNo = text.match(/\b(?:portal|ticket|complaint|request)\s*(?:no\.?|number|id)?[:\s-]*([A-Z0-9/-]{4,})/i)?.[1] ?? "";
  const saralId = text.match(/\b(?:saral|beneficiary)\s*(?:id|no\.?)?[:\s-]*([A-Z0-9/-]{3,})/i)?.[1] ?? "";
  const named = text.match(/\b(?:name|customer|farmer)[:\s-]+([A-Za-z][A-Za-z ]{2,40}?)(?=\s+(?:mobile|phone|pincode|serial|portal|saral)\b|$)/i)?.[1]?.trim() ?? "";
  return { phone, customerName: named, pincode, serialNo, portalNo, saralId };
}

export function classifyLookup(value: string) {
  const trimmed = value.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  if (/^[6-9]\d{9}$/.test(digits) && digits.length === 10) return { kind: "phone" as const, value: digits };
  if (/^[1-9]\d{5}$/.test(digits) && trimmed.replace(/\s/g, "").length === 6) return { kind: "pincode" as const, value: digits };
  if (/^[A-Z0-9-]{4,}$/i.test(trimmed) && /\d/.test(trimmed) && trimmed.length >= 6) return { kind: "serial" as const, value: trimmed };
  return { kind: "portal" as const, value: trimmed };
}
