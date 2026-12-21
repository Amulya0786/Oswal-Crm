import { prisma } from "./db";
import { deskScopeSql, scopeSql } from "./scope";
import { assessPortalPenalty, DEFAULT_PORTAL_RULES, type PortalRule } from "@/lib/portal-penalty";
import { portalMismatch } from "@/lib/portal-reconcile";
import type { SessionUser } from "@/lib/types";
import { Prisma } from "@prisma/client";

export async function loadPortalRules(): Promise<PortalRule[]> {
  const rows = await prisma.portalSlaRule.findMany({ orderBy: [{ portal: "asc" }, { stateName: "asc" }] });
  if (!rows.length) return DEFAULT_PORTAL_RULES;
  return rows.map((row) => ({
    portal: row.portal,
    stateName: row.stateName,
    slaDays: row.slaDays,
    graceDays: row.graceDays,
    approachDays: row.approachDays,
    penaltyPerDay: row.penaltyPerDay,
  }));
}

export async function loadPenaltyMonitor(user: SessionUser, scope: string, filters: { portal?: string; stateId?: string }) {
  const rules = await loadPortalRules();
  const where = deskScopeSql(user, scope, "c");
  const extra: Prisma.Sql[] = [Prisma.sql`c.portal IS NOT NULL AND c.portal <> 'NONE'`, Prisma.sql`c.status IN ('OPEN','ASSIGNED','REASSIGNED','PENDING','PENDING_CLOSURE')`];
  if (filters.portal) extra.push(Prisma.sql`c.portal = ${filters.portal}`);
  if (filters.stateId) extra.push(Prisma.sql`c."stateId" = ${filters.stateId}`);
  const rows = await prisma.$queryRaw<{
    id: string; ticketNo: string; portal: string; portalNo: string | null; stateName: string | null; stateId: string | null;
    status: string; bookDate: Date; customerName: string;
  }[]>`
    SELECT c.id, c."ticketNo", c.portal, c."portalNo", c."stateName", c."stateId", c.status, c."bookDate", c."customerName"
    FROM "Complaint" c
    WHERE ${where} AND ${Prisma.join(extra, " AND ")}
    ORDER BY c."bookDate" ASC
    LIMIT 500
  `;
  const now = new Date();
  const items = rows.map((row) => {
    const penalty = assessPortalPenalty({ portal: row.portal, stateName: row.stateName, status: row.status, bookDate: new Date(row.bookDate), now, rules });
    return { ...row, penalty };
  });
  const exposure = items.reduce((sum, row) => sum + (row.penalty?.penaltyRupees ?? 0), 0);
  return { rules, items, exposure };
}

export async function loadReconciliation(user: SessionUser, scope: string, portal?: string) {
  const where = scopeSql(user, scope, "c");
  const portalSql = portal ? Prisma.sql`AND c.portal = ${portal}` : Prisma.empty;
  const rows = await prisma.$queryRaw<{
    id: string; ticketNo: string; portal: string; portalNo: string | null; portalStatus: string | null; status: string; stateName: string | null; customerName: string; closedAt: Date | null;
  }[]>`
    SELECT c.id, c."ticketNo", c.portal, c."portalNo", c."portalStatus", c.status, c."stateName", c."customerName", c."closedAt"
    FROM "Complaint" c
    WHERE ${where}
      AND c.portal IS NOT NULL AND c.portal <> 'NONE'
      AND c.status IN ('CLOSED', 'CLOSED_UNVERIFIED', 'HAPPY_CALLING')
      ${portalSql}
    ORDER BY c."closedAt" DESC NULLS LAST
    LIMIT 500
  `;
  return rows.filter((row) => portalMismatch(row));
}
