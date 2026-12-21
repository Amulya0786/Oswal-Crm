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
  const [penalty, videoRows, insuranceRows, openRows] = await Promise.all([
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
  ]);
  const risk = penalty.items.filter((row) => row.penalty && (row.penalty.penaltyRunning || row.penalty.overdue || row.penalty.approaching));
  return {
    exposure: penalty.exposure,
    penaltyRisk: risk.length,
    videoPending: videoRows[0]?.n ?? 0,
    insuranceOld: insuranceRows[0]?.n ?? 0,
    allOpen: openRows[0]?.n ?? 0,
    queue: risk.slice(0, 8),
  };
}
