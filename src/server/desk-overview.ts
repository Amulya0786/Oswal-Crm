import { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/types";
import { prisma } from "./db";
import { deskScopeSql } from "./scope";
import { loadPenaltyMonitor } from "./portal-monitor";
import { midnightShift } from "@/lib/time";

const ACTIVE = Prisma.sql`'OPEN','ASSIGNED','REASSIGNED','PENDING','PENDING_CLOSURE'`;

export async function loadDeskOverview(user: SessionUser, scope: string) {
  const where = deskScopeSql(user, scope, "c");
  const now = new Date();
  const [penalty, videoRows, insuranceRows, openRows, statusRows, staleRows, todayRows] = await Promise.all([
    loadPenaltyMonitor(user, scope, {}),
    prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM "Complaint" c
      WHERE ${where}
        AND c.portal = 'MSEDCL'
        AND c.status IN (${ACTIVE})
        AND (c."msedclVideoUrl" IS NULL OR c."msedclVideoUrl" = '')
        AND NOT EXISTS (
          SELECT 1 FROM "FieldMedia" m
          WHERE m."complaintId" = c.id AND UPPER(m.kind) IN ('SITE_VIDEO', 'VIDEO')
        )
    `,
    prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM "Complaint" c
      WHERE ${where}
        AND c."callType" = 'INSURANCE'
        AND c.status IN (${ACTIVE})
        AND c."bookDate" < ${midnightShift(now, -30)}
    `,
    prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM "Complaint" c
      WHERE ${where} AND c.status IN (${ACTIVE})
    `,
    prisma.$queryRaw<{ status: string; n: number; archived: number; reassigned: number }[]>`
      SELECT c.status,
        COUNT(*) FILTER (WHERE c.archived = false)::int AS n,
        COUNT(*) FILTER (WHERE c.archived = true)::int AS archived,
        COUNT(*) FILTER (WHERE c."reassignedOnce" = true AND c.archived = false)::int AS reassigned
      FROM "Complaint" c
      WHERE ${where}
      GROUP BY c.status
    `,
    prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM "Complaint" c
      WHERE ${where}
        AND c.status IN (${ACTIVE})
        AND c."updatedAt" < ${new Date(now.getTime() - 5 * 86400000)}
    `,
    prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM "Complaint" c
      WHERE ${where}
        AND (
          (c.portal IN ('MSEDCL','HAREDA','MEDA','PM_KUSUM') AND c.status IN (${ACTIVE}) AND c."bookDate" < ${midnightShift(now, -6)})
          OR (c.status IN ('CLOSED','HAPPY_CALLING') AND c.portal IN ('MSEDCL','HAREDA','MEDA') AND (c."portalStatus" IS NULL OR c."portalStatus" NOT ILIKE '%close%'))
          OR (c."callType" = 'INSURANCE' AND c.status IN (${ACTIVE}) AND c."bookDate" < ${midnightShift(now, -30)})
          OR (c.status = 'OPEN' AND c."happyStatus" = 'REOPENED')
        )
    `,
  ]);
  const risk = penalty.items.filter((row) => row.penalty && (row.penalty.penaltyRunning || row.penalty.overdue || row.penalty.approaching));
  return {
    exposure: penalty.exposure,
    penaltyRisk: risk.length,
    videoPending: videoRows[0]?.n ?? 0,
    insuranceOld: insuranceRows[0]?.n ?? 0,
    allOpen: openRows[0]?.n ?? 0,
    unassigned: statusRows.find((row) => row.status === "OPEN")?.n ?? 0,
    assigned: statusRows.filter((row) => row.status === "ASSIGNED" || row.status === "REASSIGNED").reduce((sum, row) => sum + row.n, 0),
    pending: statusRows.find((row) => row.status === "PENDING")?.n ?? 0,
    closed: statusRows.find((row) => row.status === "CLOSED")?.n ?? 0,
    happy: statusRows.find((row) => row.status === "HAPPY_CALLING")?.n ?? 0,
    cancelled: statusRows.find((row) => row.status === "CANCELLED")?.n ?? 0,
    pendingClosure: statusRows.find((row) => row.status === "PENDING_CLOSURE")?.n ?? 0,
    closedUnverified: statusRows.find((row) => row.status === "CLOSED_UNVERIFIED")?.n ?? 0,
    stale: staleRows[0]?.n ?? 0,
    today: todayRows[0]?.n ?? 0,
    archived: statusRows.reduce((sum, row) => sum + row.archived, 0),
    reassigned: statusRows.reduce((sum, row) => sum + row.reassigned, 0),
    queue: risk.slice(0, 8),
  };
}
