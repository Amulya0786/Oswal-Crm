export type FraudInput = {
  assignedAt?: Date | string | null;
  closedAt?: Date | string | null;
  arrived?: boolean;
  gpsFar?: boolean;
  closeDistanceKm?: number | null;
  serialCount?: number;
};

export function fraudReasons(input: FraudInput) {
  const reasons: string[] = [];
  if (input.assignedAt && input.closedAt) {
    const minutes = (new Date(input.closedAt).getTime() - new Date(input.assignedAt).getTime()) / 60000;
    if (minutes >= 0 && minutes < 10 && !input.arrived) reasons.push("Closed within 10 minutes of assignment without a site visit");
  }
  if (input.gpsFar || (input.closeDistanceKm != null && input.closeDistanceKm > 25)) {
    reasons.push("Closure GPS is far from the registered site");
  }
  if ((input.serialCount ?? 0) >= 3) reasons.push("Same serial or pump batch has 3 or more complaints");
  return reasons;
}

export function fraudFlagged(input: FraudInput) {
  return fraudReasons(input).length > 0;
}
