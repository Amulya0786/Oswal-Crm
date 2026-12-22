import { Prisma } from "@prisma/client";
import ExcelJS from "exceljs";
import { prisma } from "./db";
import { ageBucket, formatDay, midnightShift } from "@/lib/time";
import { portalLabel } from "@/lib/portal";
import { ageingRowOk } from "@/lib/ageing-sheet";
import { textPdf } from "@/lib/pdf";
import { scopeSql } from "./scope";
import type { SessionUser } from "@/lib/types";

export type AgeingMatrixRow = {
  state: string;
  partner: string;
  portal: string;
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

export type AgeingOldRow = {
  ticketNo: string;
  customerName: string;
  stateName: string | null;
  partner: string;
  portal: string | null;
  portalNo: string | null;
  status: string;
  bookDate: Date;
};

const PENDING = Prisma.sql`c.status NOT IN ('CLOSED', 'CLOSED_UNVERIFIED', 'HAPPY_CALLING', 'CANCELLED') AND c."excludeFromMis" = false AND c.archived = false`;

export async function loadAgeingReport(now = new Date(), user?: SessionUser, scope = "all") {
  const scoped = user ? scopeSql(user, scope, "c") : Prisma.sql`TRUE`;
  const start3 = midnightShift(now, -3);
  const start7 = midnightShift(now, -7);
  const start15 = midnightShift(now, -15);
  const start30 = midnightShift(now, -30);
  const tomorrow = midnightShift(now, 1);
  const matrix = await prisma.$queryRaw<AgeingMatrixRow[]>`
    SELECT COALESCE(NULLIF(c."stateName", ''), 'Unknown') AS state,
      COALESCE(co."shortName", 'Unknown') AS partner,
      COALESCE(c.portal, 'UNSET') AS portal,
      COUNT(*) FILTER (WHERE ${PENDING} AND c."bookDate" >= ${start7} AND c."bookDate" < ${tomorrow})::int AS b07,
      COUNT(*) FILTER (WHERE ${PENDING} AND c."bookDate" >= ${start15} AND c."bookDate" < ${start7})::int AS b815,
      COUNT(*) FILTER (WHERE ${PENDING} AND c."bookDate" >= ${start30} AND c."bookDate" < ${start15})::int AS b1630,
      COUNT(*) FILTER (WHERE ${PENDING} AND c."bookDate" < ${start30})::int AS b30,
      COUNT(*) FILTER (WHERE ${PENDING} AND c."bookDate" >= ${start3} AND c."bookDate" < ${tomorrow})::int AS p03,
      COUNT(*) FILTER (WHERE ${PENDING} AND c."bookDate" >= ${start7} AND c."bookDate" < ${start3})::int AS p47,
      COUNT(*) FILTER (WHERE ${PENDING} AND c."bookDate" < ${start7})::int AS p8,
      COUNT(*) FILTER (WHERE ${PENDING})::int AS total,
      COUNT(*) FILTER (WHERE c.status IN ('CLOSED', 'CLOSED_UNVERIFIED', 'HAPPY_CALLING') AND c."excludeFromMis" = false)::int AS closed
    FROM "Complaint" c
    LEFT JOIN "Company" co ON co.id = c."companyId"
    WHERE c."excludeFromMis" = false AND ${scoped}
    GROUP BY 1, 2, 3
    HAVING COUNT(*) FILTER (WHERE ${PENDING}) > 0 OR COUNT(*) FILTER (WHERE c.status IN ('CLOSED', 'CLOSED_UNVERIFIED', 'HAPPY_CALLING')) > 0
    ORDER BY 1, 2, 3
  `;
  const older = await prisma.$queryRaw<AgeingOldRow[]>`
    SELECT c."ticketNo", c."customerName", c."stateName", COALESCE(co."shortName", 'Unknown') AS partner,
      c.portal, COALESCE(c."portalNo", c."msedclRequestNo", c."saralId") AS "portalNo", c.status, c."bookDate"
    FROM "Complaint" c
    LEFT JOIN "Company" co ON co.id = c."companyId"
    WHERE ${PENDING} AND ${scoped} AND c."bookDate" < ${start30}
    ORDER BY c."bookDate" ASC
    LIMIT 500
  `;
  const broken = matrix.filter((row) => !ageingRowOk({
    b07: Number(row.b07), b815: Number(row.b815), b1630: Number(row.b1630), b30: Number(row.b30),
    p03: Number(row.p03), p47: Number(row.p47), p8: Number(row.p8),
    total: Number(row.total), closed: Number(row.closed),
  }));
  return { now, matrix, older, reconciled: broken.length === 0, broken: broken.length };
}

function groupLabel(row: AgeingMatrixRow) {
  return `${row.partner} / ${portalLabel(row.portal === "UNSET" ? null : row.portal)}`;
}

export async function ageingWorkbook(report: Awaited<ReturnType<typeof loadAgeingReport>>) {
  const book = new ExcelJS.Workbook();
  const standard = book.addWorksheet("Standard ageing");
  standard.addRow(["State", "Portal / Brand", "0–7 days", "8–15 days", "16–30 days", "30+ days", "Pending total", "Closed"]);
  for (const row of report.matrix) {
    standard.addRow([row.state, groupLabel(row), Number(row.b07), Number(row.b815), Number(row.b1630), Number(row.b30), Number(row.total), Number(row.closed)]);
  }
  const portal = book.addWorksheet("Portal sheet ageing");
  portal.addRow(["State", "Portal / Brand", "0–3 days", "4–7 days", "8+ days", "Pending total", "Closed"]);
  for (const row of report.matrix) {
    portal.addRow([row.state, groupLabel(row), Number(row.p03), Number(row.p47), Number(row.p8), Number(row.total), Number(row.closed)]);
  }
  const check = book.addWorksheet("Reconciliation");
  check.addRow(["Check", report.reconciled ? "Row totals match both ageing views" : `${report.broken} rows do not reconcile`]);
  check.addRow(["Rule", "Pending total equals 0-7 + 8-15 + 16-30 + 30+ and also 0-3 + 4-7 + 8+. Closed is not included in pending."]);
  const old = book.addWorksheet("30+ days");
  old.addRow(["Complaint", "Customer", "State", "Partner", "Portal", "Portal no", "Status", "Booked", "Bucket"]);
  for (const row of report.older) {
    old.addRow([row.ticketNo, row.customerName, row.stateName ?? "", row.partner, portalLabel(row.portal), row.portalNo ?? "", row.status, formatDay(row.bookDate), ageBucket(new Date(row.bookDate), report.now)]);
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

export function ageingPdf(report: Awaited<ReturnType<typeof loadAgeingReport>>) {
  const lines = [
    `Daily Portal and State Ageing Sheet ${formatDay(report.now)}`,
    report.reconciled ? "Reconciled: pending totals match both ageing views." : `Not reconciled: ${report.broken} rows.`,
    "Standard: State · portal/brand · 0-7 · 8-15 · 16-30 · 30+ · pending · closed",
  ];
  for (const row of report.matrix.slice(0, 18)) {
    lines.push(`${row.state} · ${groupLabel(row)} · ${row.b07} · ${row.b815} · ${row.b1630} · ${row.b30} · ${row.total} · ${row.closed}`);
  }
  lines.push("Portal sheet: State · portal/brand · 0-3 · 4-7 · 8+ · pending · closed");
  for (const row of report.matrix.slice(0, 18)) {
    lines.push(`${row.state} · ${groupLabel(row)} · ${row.p03} · ${row.p47} · ${row.p8} · ${row.total} · ${row.closed}`);
  }
  if (report.matrix.length > 18) lines.push(`${report.matrix.length - 18} more rows are in the Excel file.`);
  return textPdf("Oswal daily ageing", lines);
}
