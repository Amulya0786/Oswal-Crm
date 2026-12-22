import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { filterSql, riskPredicate, scopeSql, type RiskContext } from "./scope";
import { ACTIVE } from "./scope";
import type { ComplaintFilters, SessionUser } from "@/lib/types";
import { CALL_TYPES, labelOf } from "@/lib/labels";
import { ageDays, kolkataMonthStart, kolkataNextMonthStart, kolkataTodayStart, kolkataYmd, midnightShift, shiftYmd } from "@/lib/time";
import { assessPortalPenalty, type PortalRule } from "@/lib/portal-penalty";
import { assessSla } from "@/lib/sla";
import { displayPhone } from "@/lib/mask";
import { forget, remember } from "./memory-cache";
import { fraudFlagged } from "@/lib/fraud-guard";
import { canonicalDistrictName, canonicalStateName } from "@/lib/india-post-places";

async function auditFlags(ids: string[]) {
  const flagged = new Set<string>();
  if (!ids.length) return flagged;
  const rows = await prisma.complaint.findMany({
    where: { id: { in: ids } },
    select: { id: true, assignedAt: true, closedAt: true, gpsFar: true, closeDistanceKm: true, serialNorm: true },
  });
  const arrived = new Set((await prisma.visitCheck.findMany({ where: { complaintId: { in: ids }, kind: "ARRIVE" }, select: { complaintId: true } })).map((row) => row.complaintId));
  const serials = [...new Set(rows.map((row) => row.serialNorm).filter((value): value is string => Boolean(value)))];
  const counts = serials.length
    ? await prisma.complaint.groupBy({ by: ["serialNorm"], where: { serialNorm: { in: serials } }, _count: { serialNorm: true } })
    : [];
  const serialCount = new Map(counts.map((row) => [row.serialNorm, row._count.serialNorm]));
  for (const row of rows) {
    if (fraudFlagged({
      assignedAt: row.assignedAt,
      closedAt: row.closedAt,
      arrived: arrived.has(row.id),
      gpsFar: row.gpsFar,
      closeDistanceKm: row.closeDistanceKm,
      serialCount: row.serialNorm ? serialCount.get(row.serialNorm) ?? 0 : 0,
    })) flagged.add(row.id);
  }
  return flagged;
}

const SORTS = new Set(["bookDate", "ticketNo", "status", "priority", "customerName", "slaDueAt", "updatedAt"]);
const COUNT_TTL_MS = 60_000;

export async function loadRiskContext(now = new Date()): Promise<RiskContext> {
  const snapshot = await remember("risk-signals", "all", COUNT_TTL_MS, async () => {
    const since = new Date(now.getTime() - 180 * 86400000);
    const [loads, histRows] = await Promise.all([
      prisma.$queryRaw<{ id: string; n: number }[]>`
        SELECT "engineerId" AS id, COUNT(*)::int AS n
        FROM "Complaint"
        WHERE status IN (${Prisma.join(ACTIVE)}) AND "engineerId" IS NOT NULL
        GROUP BY "engineerId"
      `,
      prisma.$queryRaw<{ call: string; hours: number | null }[]>`
        SELECT "callType" AS call, AVG(EXTRACT(EPOCH FROM ("closedAt" - "bookDate")) / 3600) AS hours
        FROM "Complaint"
        WHERE status IN ('CLOSED', 'HAPPY_CALLING') AND "closedAt" IS NOT NULL AND "closedAt" >= ${since}
        GROUP BY "callType"
      `,
    ]);
    const loadCounts = new Map<string, number>();
    const loadIds: string[] = [];
    for (const row of loads) {
      const n = Number(row.n);
      if (!row.id) continue;
      loadCounts.set(row.id, n);
      if (n >= 10) loadIds.push(row.id);
    }
    const hist: Record<string, number> = {};
    for (const row of histRows) if (row.hours != null) hist[row.call] = Number(row.hours);
    return { loadIds, loadCounts, hist };
  });
  const portalRules = await remember("portal-rules", "all", COUNT_TTL_MS, async () => {
    const { loadPortalRules } = await import("./portal-monitor");
    return loadPortalRules();
  });
  return { now, ...snapshot, portalRules };
}

export function clearSignalCache() {
  forget("risk-signals");
}

type RawRow = {
  id: string;
  ticketNo: string;
  bookDate: Date;
  customerName: string;
  phone: string;
  districtName: string | null;
  stateName: string | null;
  districtId: string | null;
  stateId: string | null;
  callType: string;
  productDetails: string | null;
  natureText: string | null;
  assignedName: string | null;
  status: string;
  priority: string;
  companyId: string;
  saralId: string | null;
  portal: string | null;
  portalNo: string | null;
  engineerId: string | null;
  finalStatus: string | null;
  scheduleDate: Date | null;
  brandName: string | null;
  slaDueAt: Date | null;
  serialNo: string | null;
  serialPending: boolean;
  repeatFlag: boolean;
  repeatReason: string | null;
  escalationLevel: number;
  source: string;
  closedAt: Date | null;
  schemeName: string | null;
  holdReason: string | null;
  updatedAt: Date;
  categoryName: string | null;
  portalStatus: string | null;
};

export type ListRow = {
  id: string;
  ticketNo: string;
  bookDate: string;
  customerName: string;
  phone: string;
  districtName: string | null;
  stateName: string | null;
  districtId: string | null;
  stateId: string | null;
  callType: string;
  productDetails: string | null;
  natureText: string | null;
  assignedName: string | null;
  status: string;
  priority: string;
  companyId: string;
  companyName: string;
  saralId: string | null;
  portal: string | null;
  portalNo: string | null;
  penaltyBadges: string[];
  penaltyRupees: number;
  ageDays: number;
  slaBreached: boolean;
  slaRisk: boolean;
  slaRiskReason: string | null;
  repeatFlag: boolean;
  repeatReason: string | null;
  escalationLevel: number;
  brandName: string | null;
  finalStatus: string | null;
  scheduleDate: string | null;
  source: string;
  serialNo: string | null;
  serialPending: boolean;
  schemeName: string | null;
  auditFlag?: boolean;
  holdReason?: string | null;
  updatedAt?: string;
  categoryName?: string | null;
  portalStatus?: string | null;
  stale?: boolean;
};

function present(row: RawRow, user: SessionUser, ctx: RiskContext, companies: Map<string, string>): ListRow {
  const signal = assessSla({
    status: row.status,
    bookDate: new Date(row.bookDate),
    slaDueAt: row.slaDueAt ? new Date(row.slaDueAt) : null,
    now: ctx.now,
    engineerOpen: row.engineerId ? ctx.loadCounts.get(row.engineerId) ?? 0 : 0,
    historicalHours: ctx.hist[row.callType] ?? null,
  });
  const end = row.closedAt && !ACTIVE.includes(row.status as (typeof ACTIVE)[number]) ? new Date(row.closedAt) : ctx.now;
  return {
    id: row.id,
    ticketNo: row.ticketNo,
    bookDate: new Date(row.bookDate).toISOString(),
    customerName: row.customerName,
    phone: displayPhone(row.phone, user.role === "TECHNICIAN"),
    districtName: canonicalDistrictName(row.stateName, row.districtName) || row.districtName,
    stateName: canonicalStateName(row.stateName) || row.stateName,
    districtId: row.districtId,
    stateId: row.stateId,
    callType: row.callType,
    productDetails: row.productDetails,
    natureText: row.natureText,
    assignedName: row.assignedName,
    status: row.status,
    priority: row.priority,
    companyId: row.companyId,
    companyName: companies.get(row.companyId) ?? "",
    saralId: row.saralId,
    portal: row.portal,
    portalNo: row.portalNo,
    penaltyBadges: assessPortalPenalty({ portal: row.portal, stateName: row.stateName, status: row.status, bookDate: new Date(row.bookDate), now: ctx.now, rules: ctx.portalRules ?? [] })?.badges ?? [],
    penaltyRupees: assessPortalPenalty({ portal: row.portal, stateName: row.stateName, status: row.status, bookDate: new Date(row.bookDate), now: ctx.now, rules: ctx.portalRules ?? [] })?.penaltyRupees ?? 0,
    ageDays: ageDays(new Date(row.bookDate), end),
    slaBreached: signal.breached,
    slaRisk: signal.risk,
    slaRiskReason: signal.reason,
    repeatFlag: row.repeatFlag,
    repeatReason: row.repeatReason,
    escalationLevel: row.escalationLevel,
    brandName: row.brandName,
    finalStatus: row.finalStatus,
    scheduleDate: row.scheduleDate ? new Date(row.scheduleDate).toISOString() : null,
    source: row.source,
    serialNo: row.serialNo,
    serialPending: Boolean(row.serialPending),
    schemeName: row.schemeName,
    auditFlag: false,
    holdReason: row.holdReason,
    updatedAt: new Date(row.updatedAt).toISOString(),
    categoryName: row.categoryName,
    portalStatus: row.portalStatus,
    stale: Date.now() - new Date(row.updatedAt).getTime() > 5 * 86400000,
  };
}

const LIST_COLUMNS = Prisma.raw(`
  "id", "ticketNo", "bookDate", "customerName", "phone", "districtName", "stateName", "districtId", "stateId",
  "callType", "productDetails", "natureText", "assignedName", "status", "priority",
  "companyId", "saralId", "portal", "portalNo", "engineerId", "finalStatus", "scheduleDate", "brandName",
  "slaDueAt", "serialNo", "serialPending", "repeatFlag", "repeatReason", "escalationLevel", "source",
  "closedAt", "schemeName", "holdReason", "updatedAt", "categoryName", "portalStatus"
`);

function listCountKey(user: SessionUser, scope: string, filters: ComplaintFilters) {
  const { cursor: _cursor, page: _page, pageSize: _pageSize, ...rest } = filters;
  const ordered = Object.fromEntries(Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)));
  return JSON.stringify({
    id: user.id,
    role: user.role,
    engineerId: user.engineerId,
    scope,
    companies: user.companyIds,
    states: user.stateIds,
    districts: user.districtIds,
    brands: user.brandIds,
    filters: ordered,
  });
}

export async function listComplaints(user: SessionUser, scope: string, filters: ComplaintFilters, now = new Date()) {
  const ctx = await loadRiskContext(now);
  const where = Prisma.sql`${scopeSql(user, scope)} AND ${filterSql(filters, ctx)}`;
  const pageSize = Math.min(Math.max(filters.pageSize ?? 50, 1), 5000);
  const page = Math.max(1, filters.page ?? 1);
  const cursor = parseCursor(filters.cursor);
  const cursorSql = cursor
    ? Prisma.sql`AND ("bookDate" < ${cursor.at} OR ("bookDate" = ${cursor.at} AND "id" < ${cursor.id}))`
    : Prisma.empty;
  const [total, rows, companies] = await Promise.all([
    cursor
      ? Promise.resolve(0)
      : remember("complaint-total", listCountKey(user, scope, filters), COUNT_TTL_MS, async () => {
        const countRows = await prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Complaint" WHERE ${where}`;
        return Number(countRows[0]?.n ?? 0);
      }),
    prisma.$queryRaw<RawRow[]>`
      SELECT ${LIST_COLUMNS}
      FROM "Complaint"
      WHERE ${where} ${cursorSql}
      ORDER BY ${filters.sort === "oldest" || filters.sort === "penalty" ? Prisma.sql`"bookDate" ASC` : filters.sort === "stale" ? Prisma.sql`"updatedAt" ASC` : Prisma.sql`"bookDate" DESC`}, "id" DESC
      LIMIT ${pageSize} OFFSET ${cursor ? 0 : (page - 1) * pageSize}
    `,
    prisma.company.findMany({ select: { id: true, shortName: true } }),
  ]);
  const names = new Map(companies.map((company) => [company.id, company.shortName]));
  const last = rows[rows.length - 1];
  const flagged = await auditFlags(rows.map((row) => row.id));
  return {
    rows: rows.map((row) => ({ ...present(row, user, ctx, names), auditFlag: flagged.has(row.id) })),
    total,
    page,
    pageSize,
    capped: false,
    nextCursor: rows.length === pageSize && last ? `${new Date(last.bookDate).toISOString()}|${last.id}` : null,
  };
}

function parseCursor(value?: string) {
  if (!value) return null;
  const split = value.indexOf("|");
  if (split < 0) return null;
  const at = new Date(value.slice(0, split));
  const id = value.slice(split + 1);
  if (!id || Number.isNaN(at.getTime())) return null;
  return { at, id };
}

export type Tile = {
  key: string;
  label: string;
  value: number;
  href: string;
  tone: string;
  hint: string;
  group: "pipeline" | "type" | "month" | "today" | "age" | "sla" | "feedback";
};

export type SerialGap = { label: string; total: number; missing: number; percent: number };

export type DashboardData = {
  tiles: Tile[];
  drill: { dimension: string; rows: { label: string; value: number; href: string }[] };
  trend: { date: string; logged: number; closed: number }[];
  recent: { id: string; ticketNo: string; customerName: string; status: string; callType: string; districtName: string | null; bookDate: string; companyName: string }[];
  companies: { id: string; shortName: string; accent: string; active: number }[];
  serialGap: { total: number; missing: number; percent: number; byState: SerialGap[]; byTechnician: SerialGap[]; bySource: SerialGap[] };
};

function tileHref(filters: ComplaintFilters, extra: Record<string, string>) {
  const params = new URLSearchParams();
  for (const key of ["stateId", "districtId", "engineerId", "productId", "callType", "companyId"] as const) {
    if (filters[key]) params.set(key, String(filters[key]));
  }
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
  const qs = params.toString();
  return qs ? `/complaints?${qs}` : "/complaints";
}

function dayKey(value: unknown) {
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

async function computeDashboard(user: SessionUser, scope: string, filters: ComplaintFilters, dimension: string, now: Date): Promise<DashboardData> {
  const ctx = await loadRiskContext(now);
  const drill: ComplaintFilters = {
    stateId: filters.stateId,
    districtId: filters.districtId,
    engineerId: filters.engineerId,
    productId: filters.productId,
    callType: filters.callType,
    companyId: filters.companyId,
  };
  const where = Prisma.sql`${scopeSql(user, scope)} AND ${filterSql(drill, ctx)}`;
  const monthStart = kolkataMonthStart(now);
  const nextMonth = kolkataNextMonthStart(now);
  const today = kolkataTodayStart(now);
  const tomorrow = midnightShift(now, 1);
  const age07 = { gte: midnightShift(now, -7), lt: tomorrow };
  const age815 = { gte: midnightShift(now, -15), lt: midnightShift(now, -7) };
  const age1630 = { gte: midnightShift(now, -30), lt: midnightShift(now, -15) };
  const age30 = midnightShift(now, -30);
  const risk = riskPredicate(ctx);
  const active = Prisma.join(ACTIVE);
  const countsP = prisma.$queryRaw<Record<string, number>[]>`
    SELECT
      COUNT(*) FILTER (WHERE status IN (${active}))::int AS active,
      COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open,
      COUNT(*) FILTER (WHERE status = 'ASSIGNED')::int AS assigned,
      COUNT(*) FILTER (WHERE status = 'REASSIGNED')::int AS reassigned,
      COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "callType" = 'BREAKDOWN')::int AS breakdown,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "callType" = 'INSTALLATION')::int AS installation,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "callType" = 'INSURANCE')::int AS insurance,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "callType" = 'MOBILE_APP')::int AS mobile,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "callType" = 'SCHEME')::int AS scheme,
      COUNT(*) FILTER (WHERE "bookDate" >= ${monthStart} AND "bookDate" < ${nextMonth})::int AS logged_month,
      COUNT(*) FILTER (WHERE status = 'CLOSED' AND "closedAt" >= ${monthStart} AND "closedAt" < ${nextMonth})::int AS closed_month,
      COUNT(*) FILTER (WHERE status = 'HAPPY_CALLING' AND "happyAt" >= ${monthStart} AND "happyAt" < ${nextMonth})::int AS happy_month,
      COUNT(*) FILTER (WHERE status = 'CANCELLED' AND "cancelledAt" >= ${monthStart} AND "cancelledAt" < ${nextMonth})::int AS cancel_month,
      COUNT(*) FILTER (WHERE "bookDate" >= ${today} AND "bookDate" < ${tomorrow})::int AS logged_today,
      COUNT(*) FILTER (WHERE status = 'CLOSED' AND "closedAt" >= ${today} AND "closedAt" < ${tomorrow})::int AS closed_today,
      COUNT(*) FILTER (WHERE status = 'HAPPY_CALLING' AND "happyAt" >= ${today} AND "happyAt" < ${tomorrow})::int AS happy_today,
      COUNT(*) FILTER (WHERE status = 'CANCELLED' AND "cancelledAt" >= ${today} AND "cancelledAt" < ${tomorrow})::int AS cancel_today,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "bookDate" >= ${age07.gte} AND "bookDate" < ${age07.lt})::int AS age_0_7,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "bookDate" >= ${age815.gte} AND "bookDate" < ${age815.lt})::int AS age_8_15,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "bookDate" >= ${age1630.gte} AND "bookDate" < ${age1630.lt})::int AS age_16_30,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "bookDate" < ${age30})::int AS age_30p,
      COUNT(*) FILTER (WHERE status IN (${active}) AND "slaDueAt" IS NOT NULL AND "slaDueAt" <= ${now})::int AS breach,
      COUNT(*) FILTER (WHERE ${risk})::int AS risk,
      COUNT(*) FILTER (WHERE "feedbackPending" = true)::int AS feedback_pending,
      COALESCE(ROUND(AVG("happyRating") FILTER (WHERE "happyRating" IS NOT NULL))::int, 0) AS feedback_score
    FROM "Complaint"
    WHERE ${where}
  `;
  const dim = dimension === "district" || dimension === "engineer" || dimension === "product" || dimension === "type" ? dimension : "state";
  const labelExpr =
    dim === "district" ? Prisma.raw(`COALESCE("districtName", 'Unknown')`) :
    dim === "engineer" ? Prisma.raw(`COALESCE("assignedName", 'Unassigned')`) :
    dim === "product" ? Prisma.raw(`COALESCE("productDetails", 'Unspecified')`) :
    dim === "type" ? Prisma.raw(`"callType"`) :
    Prisma.raw(`COALESCE("stateName", 'Unknown')`);
  const idExpr =
    dim === "district" ? Prisma.raw(`COALESCE("districtId", '')`) :
    dim === "engineer" ? Prisma.raw(`COALESCE("engineerId", '')`) :
    dim === "product" ? Prisma.raw(`COALESCE("productId", '')`) :
    dim === "type" ? Prisma.raw(`"callType"`) :
    Prisma.raw(`COALESCE("stateId", '')`);
  const paramKey = dim === "district" ? "districtId" : dim === "engineer" ? "engineerId" : dim === "product" ? "productId" : dim === "type" ? "callType" : "stateId";

  const start = midnightShift(now, -29);
  const gap = (expr: Prisma.Sql) => prisma.$queryRaw<{ label: string; total: number; missing: number }[]>`
    SELECT ${expr} AS label, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE "serialNorm" IS NULL)::int AS missing
    FROM "Complaint" WHERE ${where}
    GROUP BY 1
    HAVING COUNT(*) FILTER (WHERE "serialNorm" IS NULL) > 0
    ORDER BY missing DESC
    LIMIT 8
  `;
  const [counts, drillRows, loggedRows, closedRows, recentRows, companyRows, companyActive, serialTotals, byState, byTechnician, bySource] = await Promise.all([
    countsP,
    prisma.$queryRaw<{ label: string; id: string; n: number }[]>`
      SELECT ${labelExpr} AS label, ${idExpr} AS id, COUNT(*)::int AS n
      FROM "Complaint"
      WHERE ${where} AND status IN (${active})
      GROUP BY 1, 2
      ORDER BY n DESC
      LIMIT 12
    `,
    prisma.$queryRaw<{ d: unknown; n: number }[]>`
      SELECT (("bookDate" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date AS d, COUNT(*)::int AS n
      FROM "Complaint" WHERE ${where} AND "bookDate" >= ${start}
      GROUP BY 1
    `,
    prisma.$queryRaw<{ d: unknown; n: number }[]>`
      SELECT (("closedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date AS d, COUNT(*)::int AS n
      FROM "Complaint"
      WHERE ${where} AND "closedAt" >= ${start} AND status IN ('CLOSED', 'HAPPY_CALLING')
      GROUP BY 1
    `,
    prisma.$queryRaw<{ id: string; ticketNo: string; customerName: string; status: string; callType: string; districtName: string | null; bookDate: Date; companyId: string }[]>`
      SELECT "id", "ticketNo", "customerName", status, "callType", "districtName", "bookDate", "companyId"
      FROM "Complaint" WHERE ${where}
      ORDER BY "bookDate" DESC
      LIMIT 6
    `,
    prisma.company.findMany({ select: { id: true, shortName: true, accent: true }, orderBy: { code: "asc" } }),
    prisma.$queryRaw<{ id: string; n: number }[]>`
      SELECT "companyId" AS id, COUNT(*)::int AS n
      FROM "Complaint"
      WHERE ${where} AND status IN (${active})
      GROUP BY "companyId"
    `,
    prisma.$queryRaw<{ total: number; missing: number }[]>`
      SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE "serialNorm" IS NULL)::int AS missing
      FROM "Complaint" WHERE ${where}
    `,
    gap(Prisma.raw(`COALESCE("stateName", 'Unknown')`)),
    gap(Prisma.raw(`COALESCE("assignedName", 'Unassigned')`)),
    gap(Prisma.raw(`COALESCE(source, 'Unknown')`)),
  ]);
  const c = counts[0] ?? {};
  const num = (key: string) => Number(c[key] ?? 0);
  const tiles: Tile[] = [
    { key: "active", group: "pipeline", tone: "navy", label: "All live calls", value: num("active"), hint: "Open, assigned and on hold", href: tileHref(drill, { statusGroup: "active" }) },
    { key: "open", group: "pipeline", tone: "info", label: "Open", value: num("open"), hint: "Not yet assigned", href: tileHref(drill, { status: "OPEN" }) },
    { key: "assigned", group: "pipeline", tone: "copper", label: "Assigned", value: num("assigned"), hint: "With a technician", href: tileHref(drill, { status: "ASSIGNED" }) },
    { key: "pending", group: "pipeline", tone: "amber", label: "Pending", value: num("pending"), hint: "Held with a reason", href: tileHref(drill, { status: "PENDING" }) },
    { key: "reassigned", group: "pipeline", tone: "violet", label: "Re-assigned", value: num("reassigned"), hint: "Moved to another technician", href: tileHref(drill, { status: "REASSIGNED" }) },
    { key: "breakdown", group: "type", tone: "bad", label: "Pending breakdown", value: num("breakdown"), hint: "Live breakdown calls", href: tileHref(drill, { statusGroup: "active", callType: "BREAKDOWN" }) },
    { key: "installation", group: "type", tone: "info", label: "Pending installation", value: num("installation"), hint: "New fitments", href: tileHref(drill, { statusGroup: "active", callType: "INSTALLATION" }) },
    { key: "insurance", group: "type", tone: "copper", label: "Pending insurance", value: num("insurance"), hint: "Survey and claims", href: tileHref(drill, { statusGroup: "active", callType: "INSURANCE" }) },
    { key: "mobile", group: "type", tone: "teal", label: "Pending mobile app", value: num("mobile"), hint: "App complaints", href: tileHref(drill, { statusGroup: "active", callType: "MOBILE_APP" }) },
    { key: "scheme", group: "type", tone: "amber", label: "Pending scheme", value: num("scheme"), hint: "MSEDCL and KUSUM", href: tileHref(drill, { statusGroup: "active", callType: "SCHEME" }) },
    { key: "logged_month", group: "month", tone: "navy", label: "Logged this month", value: num("logged_month"), hint: "Complaints booked", href: tileHref(drill, { booked: "month" }) },
    { key: "closed_month", group: "month", tone: "good", label: "Closed this month", value: num("closed_month"), hint: "Status closed", href: tileHref(drill, { closed: "month" }) },
    { key: "happy_month", group: "month", tone: "teal", label: "Happy call this month", value: num("happy_month"), hint: "Phone feedback done", href: tileHref(drill, { happy: "month" }) },
    { key: "cancel_month", group: "month", tone: "stone", label: "Cancelled", value: num("cancel_month"), hint: "This month", href: tileHref(drill, { cancelled: "month" }) },
    { key: "logged_today", group: "today", tone: "navy", label: "Logged today", value: num("logged_today"), hint: "Since midnight IST", href: tileHref(drill, { booked: "today" }) },
    { key: "closed_today", group: "today", tone: "good", label: "Closed today", value: num("closed_today"), hint: "Closed since midnight", href: tileHref(drill, { closed: "today" }) },
    { key: "happy_today", group: "today", tone: "teal", label: "Happy call", value: num("happy_today"), hint: "Phone feedback today", href: tileHref(drill, { happy: "today" }) },
    { key: "cancel_today", group: "today", tone: "stone", label: "Cancelled today", value: num("cancel_today"), hint: "Cancelled today", href: tileHref(drill, { cancelled: "today" }) },
    { key: "age_0_7", group: "age", tone: "good", label: "0–7 days", value: num("age_0_7"), hint: "Booked this week", href: tileHref(drill, { ageing: "0-7" }) },
    { key: "age_8_15", group: "age", tone: "info", label: "8–15 days", value: num("age_8_15"), hint: "Needs a push", href: tileHref(drill, { ageing: "8-15" }) },
    { key: "age_16_30", group: "age", tone: "amber", label: "16–30 days", value: num("age_16_30"), hint: "Ageing", href: tileHref(drill, { ageing: "16-30" }) },
    { key: "age_30p", group: "age", tone: "bad", label: "30+ days", value: num("age_30p"), hint: "Older than 30 days", href: tileHref(drill, { ageing: "30+" }) },
    { key: "breach", group: "sla", tone: "bad", label: "SLA breached", value: num("breach"), hint: "Past the promise time", href: tileHref(drill, { breach: "1" }) },
    { key: "risk", group: "sla", tone: "amber", label: "At risk", value: num("risk"), hint: "Likely to breach", href: tileHref(drill, { risk: "1" }) },
    { key: "feedback_score", group: "feedback", tone: "good", label: "WhatsApp rating", value: num("feedback_score"), hint: "Average of 1 to 5", href: "/feedback" },
    { key: "feedback_pending", group: "feedback", tone: "amber", label: "Ratings waiting", value: num("feedback_pending"), hint: "Closed visits with no score yet", href: "/feedback" },
  ];
  const names = new Map(companyRows.map((company) => [company.id, company.shortName]));
  const loggedMap = new Map(loggedRows.map((row) => [dayKey(row.d), Number(row.n)]));
  const closedMap = new Map(closedRows.map((row) => [dayKey(row.d), Number(row.n)]));
  const ymd = kolkataYmd(now);
  const trend = Array.from({ length: 30 }, (_, index) => {
    const shifted = shiftYmd(ymd.y, ymd.m, ymd.d, -29 + index);
    const key = `${shifted.y}-${String(shifted.m).padStart(2, "0")}-${String(shifted.d).padStart(2, "0")}`;
    return { date: key.slice(5), logged: loggedMap.get(key) ?? 0, closed: closedMap.get(key) ?? 0 };
  });
  const activeByCompany = new Map(companyActive.map((row) => [row.id, Number(row.n)]));
  const shape = (rows: { label: string; total: number; missing: number }[]): SerialGap[] => rows.map((row) => ({
    label: row.label,
    total: Number(row.total),
    missing: Number(row.missing),
    percent: Number(row.total) ? Math.round((Number(row.missing) / Number(row.total)) * 1000) / 10 : 0,
  }));
  const serialTotal = Number(serialTotals[0]?.total ?? 0);
  const serialMissing = Number(serialTotals[0]?.missing ?? 0);
  return {
    tiles,
    drill: {
      dimension: dim,
      rows: drillRows.map((row) => ({
        label: dim === "type" ? labelOf(CALL_TYPES, row.label) : row.label,
        value: Number(row.n),
        href: tileHref(drill, { statusGroup: "active", ...(row.id ? { [paramKey]: row.id } : {}) }),
      })),
    },
    trend,
    recent: recentRows.map((row) => ({
      id: row.id,
      ticketNo: row.ticketNo,
      customerName: row.customerName,
      status: row.status,
      callType: row.callType,
      districtName: row.districtName,
      bookDate: new Date(row.bookDate).toISOString(),
      companyName: names.get(row.companyId) ?? "",
    })),
    companies: companyRows.map((company) => ({
      id: company.id,
      shortName: company.shortName,
      accent: company.accent,
      active: activeByCompany.get(company.id) ?? 0,
    })),
    serialGap: {
      total: serialTotal,
      missing: serialMissing,
      percent: serialTotal ? Math.round((serialMissing / serialTotal) * 1000) / 10 : 0,
      byState: shape(byState),
      byTechnician: shape(byTechnician),
      bySource: shape(bySource),
    },
  };
}

export async function getDashboard(user: SessionUser, scope: string, filters: ComplaintFilters, dimension = "state", now = new Date()) {
  const key = JSON.stringify({ user: user.id, scope, filters, dimension });
  return remember("dashboard", key, COUNT_TTL_MS, () => computeDashboard(user, scope, filters, dimension, now));
}
