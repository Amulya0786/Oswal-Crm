import { prisma } from "./db";
import { HttpError } from "./http";
import { deskScopeSql } from "./scope";
import { fraudFlagged } from "@/lib/fraud-guard";
import { happyRedFlags, isGovtPortal, nextHappyAttempt, satisfactionRating, type HappyAnswers } from "@/lib/happy-calling";
import type { SessionUser } from "@/lib/types";

function canUseHappyDesk(user: SessionUser) {
  return user.caps.happy || user.role === "STATE_HEAD" || user.role === "AREA_MANAGER" || user.role === "ADMIN";
}

export async function loadHappyQueue(user: SessionUser, scope: string) {
  if (!canUseHappyDesk(user)) throw new HttpError(403, "Happy Calling is for the call centre, state head, and admin");
  const where = deskScopeSql(user, scope, "c");
  const rows = await prisma.$queryRaw<{
    id: string; ticketNo: string; customerName: string; phone: string; portal: string | null; status: string;
    closedAt: Date | null; assignedName: string | null; natureText: string | null; happyStatus: string; happyAttempts: number;
    integrityReason: string | null; assignedAt: Date | null; gpsFar: boolean; closeDistanceKm: number | null; serialNorm: string | null;
  }[]>`
    SELECT c.id, c."ticketNo", c."customerName", c.phone, c.portal, c.status, c."closedAt", c."assignedName", c."natureText",
      c."happyStatus", c."happyAttempts", c."integrityReason", c."assignedAt", c."gpsFar", c."closeDistanceKm", c."serialNorm"
    FROM "Complaint" c
    WHERE ${where}
      AND c.status IN ('CLOSED','CLOSED_UNVERIFIED')
      AND c."happyAt" IS NULL
      AND COALESCE(c."happyStatus", 'PENDING') IN ('PENDING', 'ALERT')
    ORDER BY c."closedAt" DESC NULLS LAST
    LIMIT 300
  `;
  const ids = rows.map((row) => row.id);
  const arrived = ids.length
    ? new Set((await prisma.visitCheck.findMany({ where: { complaintId: { in: ids }, kind: "ARRIVE" }, select: { complaintId: true } })).map((row) => row.complaintId))
    : new Set<string>();
  const ranked = rows.map((row) => {
    const fraud = fraudFlagged({
      assignedAt: row.assignedAt,
      closedAt: row.closedAt,
      arrived: arrived.has(row.id),
      gpsFar: row.gpsFar,
      closeDistanceKm: row.closeDistanceKm,
    }) || Boolean(row.integrityReason);
    return { ...row, fraud, portalPriority: isGovtPortal(row.portal) };
  }).sort((a, b) => Number(b.portalPriority) - Number(a.portalPriority) || Number(b.fraud) - Number(a.fraud) || (b.closedAt?.getTime() ?? 0) - (a.closedAt?.getTime() ?? 0));

  const summaryRows = await prisma.$queryRaw<{ pending: number; verified: number; reopened: number; alerts: number; unreachable: number }[]>`
    SELECT
      COUNT(*) FILTER (WHERE c.status IN ('CLOSED','CLOSED_UNVERIFIED') AND c."happyAt" IS NULL AND COALESCE(c."happyStatus",'PENDING') = 'PENDING')::int AS pending,
      COUNT(*) FILTER (WHERE c."happyStatus" = 'VERIFIED' OR c.status = 'HAPPY_CALLING')::int AS verified,
      COUNT(*) FILTER (WHERE c."happyStatus" = 'REOPENED')::int AS reopened,
      COUNT(*) FILTER (WHERE c."integrityReason" IS NOT NULL)::int AS alerts,
      COUNT(*) FILTER (WHERE c."happyStatus" = 'UNREACHABLE')::int AS unreachable
    FROM "Complaint" c WHERE ${where}
  `;
  return { rows: ranked, summary: summaryRows[0] ?? { pending: 0, verified: 0, reopened: 0, alerts: 0, unreachable: 0 } };
}

async function loadTicket(user: SessionUser, scope: string, id: string) {
  const row = await prisma.complaint.findFirst({ where: { OR: [{ id }, { ticketNo: id }] } });
  if (!row) throw new HttpError(404, "Complaint not found");
  const { canSee } = await import("./scope");
  if (!canSee(user, scope, row)) throw new HttpError(404, "Complaint not found");
  return row;
}

export async function recordHappyAttempt(user: SessionUser, scope: string, id: string, reason: string) {
  if (!user.caps.happy && user.role !== "ADMIN") throw new HttpError(403, "Happy calling is for the call centre");
  const current = await loadTicket(user, scope, id);
  if (current.status !== "CLOSED" && current.status !== "CLOSED_UNVERIFIED") throw new HttpError(400, "Close the complaint before happy calling");
  const next = nextHappyAttempt(current.happyAttempts ?? 0);
  const label = reason === "SWITCHED_OFF" ? "Switched Off" : reason === "CALL_BACK" ? "Call Back Later" : "No Answer";
  await prisma.$transaction(async (tx) => {
    await tx.complaint.update({
      where: { id: current.id },
      data: { happyAttempts: next.attempts, happyStatus: next.status },
    });
    await tx.complaintEvent.create({
      data: { complaintId: current.id, actorId: user.id, actorName: user.name, type: "HAPPY_ATTEMPT", message: `${label} · attempt ${next.attempts}${next.unreachable ? " · Unreachable (3 attempts)" : ""}` },
    });
  });
  return { attempts: next.attempts, status: next.status };
}

export async function saveHappyVerification(user: SessionUser, scope: string, id: string, answers: HappyAnswers) {
  if (!user.caps.happy && user.role !== "ADMIN") throw new HttpError(403, "Happy calling is for the call centre");
  const current = await loadTicket(user, scope, id);
  if (current.status !== "CLOSED" && current.status !== "CLOSED_UNVERIFIED") throw new HttpError(400, "Close the complaint before happy calling");
  const flags = happyRedFlags(answers);
  const rating = satisfactionRating(answers.satisfaction);
  await prisma.$transaction(async (tx) => {
    await tx.complaint.update({
      where: { id: current.id },
      data: {
        happyPumpRunning: answers.pumpRunning,
        happyVisited: answers.technicianVisited,
        happyExtraMoney: answers.extraMoney,
        happySatisfaction: answers.satisfaction,
        happyRemarks: answers.remark?.trim() || null,
        happyRating: rating,
        happyAt: flags.length ? null : new Date(),
        happyStatus: flags.length ? "PENDING" : "VERIFIED",
        status: flags.length ? current.status : "HAPPY_CALLING",
        finalStatus: flags.length ? current.finalStatus : "Happy Calling Done",
        feedbackPending: false,
      },
    });
    await tx.complaintEvent.create({
      data: {
        complaintId: current.id,
        actorId: user.id,
        actorName: user.name,
        type: "HAPPY",
        message: `Happy calling · pump ${answers.pumpRunning ? "running" : "not running"} · visit ${answers.technicianVisited ? "yes" : "no"} · extra money ${answers.extraMoney ? "yes" : "no"} · ${answers.satisfaction.toLowerCase()}${answers.remark ? ` · ${answers.remark}` : ""}`,
      },
    });
  });
  return { flags, verified: flags.length === 0 };
}

export async function reopenFromHappy(user: SessionUser, scope: string, id: string, reason: string) {
  if (!user.caps.happy && user.role !== "ADMIN" && user.role !== "STATE_HEAD") throw new HttpError(403, "You cannot reopen from Happy Calling");
  const current = await loadTicket(user, scope, id);
  await prisma.$transaction(async (tx) => {
    await tx.complaint.update({
      where: { id: current.id },
      data: {
        status: "OPEN",
        finalStatus: "Open",
        engineerId: null,
        assignedName: null,
        assignedAt: null,
        closedAt: null,
        happyStatus: "REOPENED",
        happyAt: new Date(),
        integrityReason: reason || current.integrityReason,
      },
    });
    await tx.complaintEvent.create({
      data: { complaintId: current.id, actorId: user.id, actorName: user.name, type: "REOPENED", message: `Reopened from Happy Calling into Unassigned · ${reason}` },
    });
  });
  return { status: "OPEN" };
}

export async function raiseHappyAlert(user: SessionUser, scope: string, id: string, reason: string) {
  if (!user.caps.happy && user.role !== "ADMIN" && user.role !== "STATE_HEAD") throw new HttpError(403, "You cannot raise an integrity alert");
  const current = await loadTicket(user, scope, id);
  await prisma.$transaction(async (tx) => {
    await tx.complaint.update({
      where: { id: current.id },
      data: { integrityReason: reason, qaFlag: true, seniorReview: true, happyStatus: current.happyStatus === "PENDING" ? "ALERT" : current.happyStatus },
    });
    await tx.complaintEvent.create({
      data: { complaintId: current.id, actorId: user.id, actorName: user.name, type: "INTEGRITY", message: `Integrity alert · ${reason}` },
    });
  });
  return { integrityReason: reason };
}

export async function happyQualityByTechnician(user: SessionUser, scope: string) {
  const where = deskScopeSql(user, scope, "c");
  return prisma.$queryRaw<{ technician: string; verifiedHappy: number; verified: number; reopened: number; neverVisited: number; moneyDemanded: number }[]>`
    SELECT COALESCE(NULLIF(btrim(c."assignedName"), ''), 'Unassigned') AS technician,
      COUNT(*) FILTER (WHERE c."happySatisfaction" = 'HAPPY' OR c."happyRating" >= 4)::int AS "verifiedHappy",
      COUNT(*) FILTER (WHERE c."happyAt" IS NOT NULL OR c.status = 'HAPPY_CALLING')::int AS verified,
      COUNT(*) FILTER (WHERE c."happyStatus" = 'REOPENED')::int AS reopened,
      COUNT(*) FILTER (WHERE c."happyVisited" = false OR c."integrityReason" ILIKE '%Never Visited%')::int AS "neverVisited",
      COUNT(*) FILTER (WHERE c."happyExtraMoney" = true OR c."integrityReason" ILIKE '%Money Demanded%')::int AS "moneyDemanded"
    FROM "Complaint" c WHERE ${where}
    GROUP BY 1 ORDER BY 2 DESC LIMIT 200
  `;
}
