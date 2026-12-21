import { ageDays } from "@/lib/time";

export function portalAgeBucket(bookDate: Date, now = new Date()) {
  const days = ageDays(bookDate, now);
  if (days <= 3) return "0–3";
  if (days <= 7) return "4–7";
  return "8+";
}

export type AgeingCheckRow = {
  b07: number;
  b815: number;
  b1630: number;
  b30: number;
  p03: number;
  p47: number;
  p8: number;
  total: number;
  closed: number;
};

/** Pending buckets must add up to the pending total. Closed is counted apart. */
export function ageingRowOk(row: AgeingCheckRow) {
  const standard = row.b07 + row.b815 + row.b1630 + row.b30;
  const portal = row.p03 + row.p47 + row.p8;
  return standard === row.total && portal === row.total && row.closed >= 0;
}
