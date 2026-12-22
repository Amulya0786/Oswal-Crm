import { Prisma } from "@prisma/client";
import type { ComplaintFilters, SessionUser } from "@/lib/types";
import { nameReviewSql } from "@/lib/names";
import { normaliseSerial } from "@/lib/quality";
import { ACTIVE_STATUSES } from "@/lib/labels";
import {
  ageingBounds,
  istMidnight,
  kolkataMonthStart,
  kolkataNextMonthStart,
  kolkataTodayStart,
  midnightShift,
} from "@/lib/time";

export const ACTIVE = [...ACTIVE_STATUSES];

export type RiskContext = {
  now: Date;
  loadIds: string[];
  loadCounts: Map<string, number>;
  hist: Record<string, number>;
  portalRules?: import("@/lib/portal-penalty").PortalRule[];
};

function col(alias: string | undefined, name: string) {
  const safe = name.replace(/[^A-Za-z0-9_]/g, "");
  return Prisma.raw(alias ? `${alias}."${safe}"` : `"${safe}"`);
}

export function scopeSql(user: SessionUser, scope: string, alias?: string) {
  const parts: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (scope !== "all") parts.push(Prisma.sql`${col(alias, "companyId")} = ${scope}`);
  else if (user.role !== "ADMIN") {
    // Call centre and call closer see every company they belong to. No membership means no company restriction.
    if (user.role === "CALL_CENTRE" || user.role === "CALL_CLOSER") {
      if (user.companyIds.length) parts.push(Prisma.sql`${col(alias, "companyId")} IN (${Prisma.join(user.companyIds)})`);
    } else {
      parts.push(user.companyIds.length ? Prisma.sql`${col(alias, "companyId")} IN (${Prisma.join(user.companyIds)})` : Prisma.sql`FALSE`);
    }
  }
  if (user.role === "TECHNICIAN") {
    parts.push(user.engineerId ? Prisma.sql`${col(alias, "engineerId")} = ${user.engineerId}` : Prisma.sql`FALSE`);
  }
  if (user.role === "DEALER") parts.push(Prisma.sql`${col(alias, "createdById")} = ${user.id}`);
  if (user.role === "OEM_PARTNER") {
    parts.push(user.brandIds.length ? Prisma.sql`${col(alias, "brandId")} IN (${Prisma.join(user.brandIds)})` : Prisma.sql`FALSE`);
  }
  if (user.role === "AREA_MANAGER") {
    parts.push(user.districtIds.length ? Prisma.sql`${col(alias, "districtId")} IN (${Prisma.join(user.districtIds)})` : Prisma.sql`FALSE`);
  }
  if (user.role === "STATE_HEAD") {
    parts.push(user.stateIds.length ? Prisma.sql`${col(alias, "stateId")} IN (${Prisma.join(user.stateIds)})` : Prisma.sql`FALSE`);
    if (user.districtIds.length && user.territoryMode !== "SHARED") {
      parts.push(Prisma.sql`${col(alias, "districtId")} IN (${Prisma.join(user.districtIds)})`);
    }
  }
  if ((user.role === "STATE_HEAD" || user.role === "AREA_MANAGER") && user.coveragePortals?.length) {
    parts.push(Prisma.sql`${col(alias, "portal")} IN (${Prisma.join(user.coveragePortals)})`);
  }
  if (user.brandIds.length && user.role !== "ADMIN" && user.role !== "CALL_CENTRE" && user.role !== "OEM_PARTNER") {
    parts.push(Prisma.sql`${col(alias, "brandId")} IN (${Prisma.join(user.brandIds)})`);
  }
  parts.push(Prisma.sql`${col(alias, "excludeFromMis")} = false`);
  return Prisma.join(parts, " AND ");
}

/** Default lists and dashboards hide tickets closed more than a year ago. */
export function liveTicketSql(alias?: string) {
  return Prisma.sql`${col(alias, "archived")} = false`;
}

export function deskScopeSql(user: SessionUser, scope: string, alias?: string) {
  return Prisma.sql`${scopeSql(user, scope, alias)} AND ${liveTicketSql(alias)}`;
}

export function canSee(
  user: SessionUser,
  scope: string,
  row: {
    companyId: string;
    districtId: string | null;
    stateId: string | null;
    engineerId: string | null;
    createdById: string | null;
    brandId: string | null;
    portal?: string | null;
  },
  opts?: { anyAssignedCompany?: boolean },
) {
  if (!opts?.anyAssignedCompany && scope !== "all" && row.companyId !== scope) return false;
  if (user.role !== "ADMIN" && !user.companyIds.includes(row.companyId)) return false;
  if (user.role === "TECHNICIAN" && (!user.engineerId || !row.engineerId || row.engineerId !== user.engineerId)) return false;
  if (user.role === "DEALER" && row.createdById !== user.id) return false;
  if (user.role === "OEM_PARTNER" && (!row.brandId || !user.brandIds.includes(row.brandId))) return false;
  if (user.role === "AREA_MANAGER" && (!row.districtId || !user.districtIds.includes(row.districtId))) return false;
  if (user.role === "STATE_HEAD" && (!row.stateId || !user.stateIds.includes(row.stateId))) return false;
  if (user.role === "STATE_HEAD" && user.districtIds.length && user.territoryMode !== "SHARED" && (!row.districtId || !user.districtIds.includes(row.districtId))) return false;
  if ((user.role === "STATE_HEAD" || user.role === "AREA_MANAGER") && user.coveragePortals?.length && (!row.portal || !user.coveragePortals.includes(row.portal))) return false;
  if (user.brandIds.length && user.role !== "ADMIN" && user.role !== "CALL_CENTRE" && user.role !== "OEM_PARTNER") {
    if (!row.brandId || !user.brandIds.includes(row.brandId)) return false;
  }
  return true;
}

function like(value: string) {
  return `%${value.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

function dayStart(value: string | undefined) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (iso) return istMidnight(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value ?? "");
  if (dmy) return istMidnight(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  return null;
}

export function riskPredicate(ctx: RiskContext, alias?: string) {
  const book = col(alias, "bookDate");
  const due = col(alias, "slaDueAt");
  const status = col(alias, "status");
  const engineer = col(alias, "engineerId");
  const callType = col(alias, "callType");
  const parts: Prisma.Sql[] = [Prisma.sql`(${ctx.now} >= ${book} + (${due} - ${book}) * 0.75)`];
  if (ctx.loadIds.length) {
    parts.push(Prisma.sql`(${engineer} IN (${Prisma.join(ctx.loadIds)}) AND ${ctx.now} >= ${book} + (${due} - ${book}) * 0.5)`);
  }
  for (const [type, hours] of Object.entries(ctx.hist)) {
    if (!Number.isFinite(hours) || hours <= 0) continue;
    const seconds = Math.round(hours * 3600);
    parts.push(
      Prisma.sql`(${callType} = ${type} AND ${ctx.now} >= ${book} + (${due} - ${book}) * 0.3 AND ${ctx.now} >= ${due} - (${seconds} * INTERVAL '1 second'))`,
    );
  }
  return Prisma.sql`(
    ${status} IN (${Prisma.join(ACTIVE)})
    AND ${due} IS NOT NULL
    AND ${due} > ${ctx.now}
    AND (${Prisma.join(parts, " OR ")})
  )`;
}

export function filterSql(filters: ComplaintFilters, ctx: RiskContext, alias?: string) {
  const now = ctx.now;
  const parts: Prisma.Sql[] = [];
  const status = col(alias, "status");
  const book = col(alias, "bookDate");
  const q = filters.q?.trim().slice(0, 2000);
  const pasted = (filters.q ?? "").toUpperCase().match(/OPL-?\d{6}-?\d{3,}/g) ?? [];
  if (pasted.length >= 2) {
    const aliases = pasted.flatMap((ticket) => [ticket, ticket.replace(/-/g, ""), ticket.replace(/^OPL(\d{6})(\d{3,})$/, "OPL-$1-$2")]);
    parts.push(Prisma.sql`${col(alias, "ticketNo")} IN (${Prisma.join([...new Set(aliases)])})`);
  } else if (q && q.length >= 2) {
    const pattern = like(q);
    const compact = q.replace(/[\s-]/g, "");
    const ticketPattern = /^OPL/i.test(compact) ? `${compact.toUpperCase()}%` : pattern;
    // Both serial columns have a trigram index. serialNorm is stored without spaces or dashes, so match that form too.
    const serialQuery = normaliseSerial(q);
    const serialSql = serialQuery.length >= 2
      ? Prisma.sql`OR ${col(alias, "serialNo")} ILIKE ${pattern} ESCAPE '\\' OR ${col(alias, "serialNorm")} ILIKE ${like(serialQuery)} ESCAPE '\\'`
      : Prisma.sql`OR ${col(alias, "serialNo")} ILIKE ${pattern} ESCAPE '\\'`;
    parts.push(Prisma.sql`(
      ${col(alias, "ticketNo")} ILIKE ${ticketPattern} ESCAPE '\\'
      OR ${col(alias, "ticketNo")} ILIKE ${/^OPL/i.test(compact) ? `${compact.toUpperCase().replace(/^OPL(\d{6})(\d+)$/, "OPL-$1-$2")}%` : pattern} ESCAPE '\\'
      OR ${col(alias, "customerName")} ILIKE ${pattern} ESCAPE '\\'
      OR ${col(alias, "phone")} ILIKE ${pattern} ESCAPE '\\'
      ${serialSql}
      OR ${col(alias, "saralId")} ILIKE ${pattern} ESCAPE '\\'
      OR ${col(alias, "portalNo")} ILIKE ${pattern} ESCAPE '\\'
      OR ${col(alias, "msedclRequestNo")} ILIKE ${pattern} ESCAPE '\\'
      OR ${col(alias, "assignedName")} ILIKE ${pattern} ESCAPE '\\'
      OR ${col(alias, "productDetails")} ILIKE ${pattern} ESCAPE '\\'
    )`);
  }
  const knownStatus = new Set<string>([...ACTIVE, "CLOSED", "CLOSED_UNVERIFIED", "HAPPY_CALLING", "CANCELLED", "PENDING_CLOSURE"]);
  if (filters.status && knownStatus.has(filters.status)) {
    parts.push(Prisma.sql`${status} = ${filters.status}`);
  } else if (filters.statusGroup === "active") {
    parts.push(Prisma.sql`${status} IN (${Prisma.join(ACTIVE)})`);
  }
  if (filters.callType) parts.push(Prisma.sql`${col(alias, "callType")} = ${filters.callType}`);
  if (filters.stateId) parts.push(Prisma.sql`${col(alias, "stateId")} = ${filters.stateId}`);
  if (filters.districtId) parts.push(Prisma.sql`${col(alias, "districtId")} = ${filters.districtId}`);
  if (filters.engineerId) parts.push(Prisma.sql`${col(alias, "engineerId")} = ${filters.engineerId}`);
  if (filters.productId) parts.push(Prisma.sql`${col(alias, "productId")} = ${filters.productId}`);
  if (filters.categoryId) parts.push(Prisma.sql`${col(alias, "categoryId")} = ${filters.categoryId}`);
  if (filters.natureId) parts.push(Prisma.sql`${col(alias, "natureId")} = ${filters.natureId}`);
  if (filters.brandId) parts.push(Prisma.sql`${col(alias, "brandId")} = ${filters.brandId}`);
  if (filters.priority) parts.push(Prisma.sql`${col(alias, "priority")} = ${filters.priority}`);
  if (filters.source) parts.push(Prisma.sql`${col(alias, "source")} = ${filters.source}`);
  if (filters.companyId) parts.push(Prisma.sql`${col(alias, "companyId")} = ${filters.companyId}`);
  if (filters.portal) parts.push(Prisma.sql`${col(alias, "portal")} = ${filters.portal}`);
  if (filters.hold === "1") parts.push(Prisma.sql`${status} = 'PENDING'`);
  if (filters.hold === "0") parts.push(Prisma.sql`${status} <> 'PENDING'`);
  if (filters.reassigned === "1") parts.push(Prisma.sql`${col(alias, "reassignedOnce")} = true`);
  if (filters.archived === "only") parts.push(Prisma.sql`${col(alias, "archived")} = true`);
  else if (filters.archived !== "1") parts.push(Prisma.sql`${col(alias, "archived")} = false`);
  if (filters.scheme === "any") {
    parts.push(Prisma.sql`(${col(alias, "callType")} = 'SCHEME' OR ${col(alias, "schemeName")} IS NOT NULL)`);
  } else if (filters.scheme) {
    parts.push(Prisma.sql`${col(alias, "schemeName")} ILIKE ${like(filters.scheme)} ESCAPE '\\'`);
  }
  const from = dayStart(filters.from);
  const to = dayStart(filters.to);
  const dateColumn = filters.dateOn === "schedule" ? col(alias, "scheduleDate") : book;
  if (from) parts.push(Prisma.sql`${dateColumn} >= ${from}`);
  if (to) parts.push(Prisma.sql`${dateColumn} < ${midnightShift(to, 1)}`);
  if (filters.booked === "today") parts.push(Prisma.sql`${book} >= ${kolkataTodayStart(now)} AND ${book} < ${midnightShift(now, 1)}`);
  if (filters.booked === "month") parts.push(Prisma.sql`${book} >= ${kolkataMonthStart(now)} AND ${book} < ${kolkataNextMonthStart(now)}`);
  if (filters.closed === "today" || filters.closed === "month") {
    const start = filters.closed === "today" ? kolkataTodayStart(now) : kolkataMonthStart(now);
    const end = filters.closed === "today" ? midnightShift(now, 1) : kolkataNextMonthStart(now);
    parts.push(Prisma.sql`${status} IN ('CLOSED','CLOSED_UNVERIFIED','HAPPY_CALLING') AND ((${col(alias, "closedAt")} >= ${start} AND ${col(alias, "closedAt")} < ${end}) OR (${status} = 'HAPPY_CALLING' AND ${col(alias, "happyAt")} >= ${start} AND ${col(alias, "happyAt")} < ${end}))`);
  }
  if (filters.happy === "today" || filters.happy === "month") {
    const start = filters.happy === "today" ? kolkataTodayStart(now) : kolkataMonthStart(now);
    const end = filters.happy === "today" ? midnightShift(now, 1) : kolkataNextMonthStart(now);
    parts.push(Prisma.sql`${status} = 'HAPPY_CALLING' AND ${col(alias, "happyAt")} >= ${start} AND ${col(alias, "happyAt")} < ${end}`);
  }
  if (filters.cancelled === "today" || filters.cancelled === "month") {
    const start = filters.cancelled === "today" ? kolkataTodayStart(now) : kolkataMonthStart(now);
    const end = filters.cancelled === "today" ? midnightShift(now, 1) : kolkataNextMonthStart(now);
    parts.push(Prisma.sql`${status} = 'CANCELLED' AND ${col(alias, "cancelledAt")} >= ${start} AND ${col(alias, "cancelledAt")} < ${end}`);
  }
  if (filters.ageing) {
    const bounds = ageingBounds(filters.ageing, now);
    if (bounds?.gte) parts.push(Prisma.sql`${book} >= ${bounds.gte}`);
    if (bounds?.lt) parts.push(Prisma.sql`${book} < ${bounds.lt}`);
    if (!filters.status) parts.push(Prisma.sql`${status} IN (${Prisma.join(ACTIVE)})`);
  }
  if (filters.breach === "1") {
    parts.push(Prisma.sql`${status} IN (${Prisma.join(ACTIVE)}) AND ${col(alias, "slaDueAt")} IS NOT NULL AND ${col(alias, "slaDueAt")} <= ${now}`);
  }
  if (filters.risk === "1") parts.push(riskPredicate(ctx, alias));
  if (filters.repeat === "1") parts.push(Prisma.sql`${col(alias, "repeatFlag")} = true`);
  if (filters.serialPending === "1") parts.push(Prisma.sql`${col(alias, "serialNorm")} IS NULL`);
  if (filters.nameReview === "1") parts.push(nameReviewSql(col(alias, "customerName")));
  if (filters.penalty === "1") {
    parts.push(Prisma.sql`${col(alias, "portal")} IS NOT NULL AND ${col(alias, "portal")} <> 'NONE' AND ${status} IN (${Prisma.join(ACTIVE)}) AND ${book} < ${midnightShift(now, -2)}`);
  }
  if (filters.video === "pending") {
    parts.push(Prisma.sql`${col(alias, "portal")} = 'MSEDCL' AND ${status} IN (${Prisma.join(ACTIVE)}) AND (${col(alias, "msedclVideoUrl")} IS NULL OR ${col(alias, "msedclVideoUrl")} = '') AND NOT EXISTS (SELECT 1 FROM "FieldMedia" m WHERE m."complaintId" = ${col(alias, "id")} AND UPPER(m.kind) IN ('SITE_VIDEO', 'VIDEO'))`);
  }
  if (filters.today === "1") {
    parts.push(Prisma.sql`(
      (${col(alias, "portal")} IN ('MSEDCL','HAREDA','MEDA','PM_KUSUM') AND ${status} IN (${Prisma.join(ACTIVE)}) AND ${book} < ${midnightShift(now, -6)})
      OR (${status} IN ('CLOSED','HAPPY_CALLING') AND ${col(alias, "portal")} IN ('MSEDCL','HAREDA','MEDA') AND (${col(alias, "portalStatus")} IS NULL OR ${col(alias, "portalStatus")} NOT ILIKE '%close%'))
      OR (${col(alias, "callType")} = 'INSURANCE' AND ${status} IN (${Prisma.join(ACTIVE)}) AND ${book} < ${midnightShift(now, -30)})
      OR (${status} = 'OPEN' AND ${col(alias, "happyStatus")} = 'REOPENED')
    )`);
  }
  if (filters.audit === "1") {
    parts.push(Prisma.sql`(
      (${col(alias, "closedAt")} IS NOT NULL AND ${col(alias, "assignedAt")} IS NOT NULL AND ${col(alias, "closedAt")} - ${col(alias, "assignedAt")} < interval '10 minutes' AND NOT EXISTS (SELECT 1 FROM "VisitCheck" v WHERE v."complaintId" = ${col(alias, "id")} AND v.kind = 'ARRIVE'))
      OR ${col(alias, "gpsFar")} = true
      OR (${col(alias, "closeDistanceKm")} IS NOT NULL AND ${col(alias, "closeDistanceKm")} > 25)
      OR (${col(alias, "serialNorm")} IS NOT NULL AND (SELECT COUNT(*) FROM "Complaint" repeat WHERE repeat."serialNorm" = ${col(alias, "serialNorm")}) >= 3)
      OR ${col(alias, "integrityReason")} IS NOT NULL
      OR ${col(alias, "qaFlag")} = true
    )`);
  }
  if (filters.insuranceOld === "1") {
    parts.push(Prisma.sql`${col(alias, "callType")} = 'INSURANCE' AND ${status} IN (${Prisma.join(ACTIVE)}) AND ${book} < ${midnightShift(now, -30)}`);
  }
  if (filters.channel) parts.push(Prisma.sql`${col(alias, "channel")} = ${filters.channel}`);
  if (filters.includeTest === "1") {
    /* scopeSql already excludes test rows; this flag is handled by the caller */
  }
  return parts.length ? Prisma.join(parts, " AND ") : Prisma.sql`TRUE`;
}

export function filtersFromRecord(input: Record<string, string | string[] | undefined>): ComplaintFilters {
  const one = (key: string) => {
    const value = input[key];
    const raw = Array.isArray(value) ? value[0] : value;
    return raw?.trim() ? raw.trim() : undefined;
  };
  const num = (key: string) => {
    const value = Number(one(key));
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };
  return {
    q: one("q"),
    status: one("status"),
    statusGroup: one("statusGroup"),
    callType: one("callType"),
    stateId: one("stateId"),
    districtId: one("districtId"),
    engineerId: one("engineerId"),
    productId: one("productId"),
    categoryId: one("categoryId"),
    natureId: one("natureId"),
    dateOn: one("dateOn"),
    hold: one("hold"),
    reassigned: one("reassigned"),
    archived: one("archived"),
    brandId: one("brandId"),
    priority: one("priority"),
    source: one("source"),
    companyId: one("companyId"),
    portal: one("portal"),
    scheme: one("scheme"),
    from: one("from"),
    to: one("to"),
    booked: one("booked"),
    closed: one("closed"),
    happy: one("happy"),
    cancelled: one("cancelled"),
    ageing: one("ageing"),
    breach: one("breach"),
    risk: one("risk"),
    repeat: one("repeat"),
    serialPending: one("serialPending"),
    asOf: one("asOf"),
    channel: one("channel"),
    includeTest: one("includeTest"),
    nameReview: one("nameReview"),
    penalty: one("penalty"),
    video: one("video"),
    insuranceOld: one("insuranceOld"),
    audit: one("audit"),
    today: one("today"),
    sort: one("sort"),
    dir: one("dir"),
    page: num("page"),
    pageSize: num("pageSize"),
  };
}
