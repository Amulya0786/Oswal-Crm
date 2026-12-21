export function canonicalPortalNo(row: { portalNo?: string | null; msedclRequestNo?: string | null; saralId?: string | null }) {
  return row.portalNo || row.msedclRequestNo || row.saralId || "";
}

export function canonicalPortalStatus(row: { portalStatus?: string | null; msedclStatus?: string | null }) {
  return row.portalStatus || row.msedclStatus || "";
}

export function canonicalSubType(row: { subType?: string | null; requestSubtype?: string | null }) {
  return row.subType || row.requestSubtype || "";
}

export function canonicalMissingSerial(row: { missingSerialReason?: string | null; serialUnavailableReason?: string | null }) {
  return row.missingSerialReason || row.serialUnavailableReason || "";
}
