import { prisma } from "./db";
import { HttpError } from "./http";
import { mergeCustomers } from "./link";
import type { SessionUser } from "@/lib/types";
import { canonicalDistrictName } from "@/lib/india-post-places";

export async function listCustomersMaster(q?: string, user?: SessionUser) {
  const customers = await prisma.customer.findMany({
    where: {
      mergedIntoId: null,
      ...(user?.role === "STATE_HEAD" ? { stateId: { in: user.stateIds.length ? user.stateIds : ["none"] } } : {}),
      ...(user?.role === "AREA_MANAGER" ? { districtId: { in: user.districtIds.length ? user.districtIds : ["none"] } } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] } : {}),
    },
    include: { state: true, district: true, assets: { select: { serialNorm: true } }, complaints: { select: { status: true, saralId: true, portalNo: true } } },
    orderBy: { name: "asc" },
    take: 200,
  });
  return customers.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    saralId: row.complaints.find((item) => item.saralId)?.saralId ?? row.complaints.find((item) => item.portalNo)?.portalNo ?? "",
    district: canonicalDistrictName(row.state?.name, row.district?.name) || row.district?.name || "",
    state: row.state?.name ?? "",
    serials: row.assets.map((asset) => asset.serialNorm).filter(Boolean).join(", "),
    total: row.complaints.length,
    open: row.complaints.filter((item) => ["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"].includes(item.status)).length,
  }));
}

export async function findCustomerDuplicates() {
  const customers = await prisma.customer.findMany({ where: { mergedIntoId: null }, select: { id: true, name: true, phone: true, phoneNorm: true } });
  const byPhone = new Map<string, typeof customers>();
  for (const row of customers) {
    const key = row.phoneNorm || row.phone;
    byPhone.set(key, [...(byPhone.get(key) ?? []), row]);
  }
  const assets = await prisma.asset.findMany({ where: { serialNorm: { not: null } }, select: { serialNorm: true, customerId: true, customer: { select: { name: true, phone: true } } } });
  const bySerial = new Map<string, typeof assets>();
  for (const row of assets) {
    if (!row.serialNorm) continue;
    bySerial.set(row.serialNorm, [...(bySerial.get(row.serialNorm) ?? []), row]);
  }
  return {
    mobiles: [...byPhone.values()].filter((rows) => rows.length > 1),
    serials: [...bySerial.entries()].filter(([, rows]) => new Set(rows.map((row) => row.customerId)).size > 1).map(([serial, rows]) => ({ serial, rows })),
  };
}

export async function mergeCustomerPair(user: SessionUser, keepId: string, dropId: string) {
  return mergeCustomers(user, keepId, dropId);
}

export async function listIssuesMaster() {
  const [issues, solutions] = await Promise.all([
    prisma.complaintIssue.findMany({ orderBy: { name: "asc" } }),
    prisma.actualSolution.findMany({ orderBy: { name: "asc" } }),
  ]);
  return { issues, solutions };
}

export async function saveIssueMaster(user: SessionUser, input: Record<string, unknown>, id?: string) {
  if (!user.caps.masterWrite) throw new HttpError(403, "Only an admin can change masters");
  const name = String(input.name ?? "").trim();
  if (!name) throw new HttpError(400, "Enter the fault category");
  const data = {
    name,
    active: input.active !== false && input.active !== "false",
    requiresVideo: Boolean(input.requiresVideo),
    requiresInsuranceDocs: Boolean(input.requiresInsuranceDocs),
    resolutionCodes: String(input.resolutionCodes ?? "").trim(),
    updatedBy: user.name,
  };
  const saved = id ? await prisma.complaintIssue.update({ where: { id }, data }) : await prisma.complaintIssue.create({ data });
  await prisma.auditLog.create({ data: { userId: user.id, entity: "ComplaintIssue", entityId: saved.id, action: id ? "UPDATE" : "CREATE", summary: `${saved.name} saved by ${user.name}` } });
  return saved;
}

export async function listPortalRules() {
  return prisma.portalSlaRule.findMany({ orderBy: [{ portal: "asc" }, { stateName: "asc" }] });
}

export async function savePortalRule(user: SessionUser, input: Record<string, unknown>, id?: string) {
  if (!user.caps.masterWrite) throw new HttpError(403, "Only an admin can change masters");
  const slaHours = Number(input.slaHours ?? 168);
  const data = {
    portal: String(input.portal ?? "").trim().toUpperCase(),
    stateName: String(input.stateName ?? "").trim(),
    slaHours,
    slaDays: Math.max(1, Math.round(slaHours / 24)),
    graceDays: Number(input.graceDays ?? 2),
    approachDays: Number(input.approachDays ?? 2),
    penaltyPerDay: Number(input.penaltyPerDay ?? 100),
    requiresVideo: input.requiresVideo !== false && input.requiresVideo !== "false",
    requiresJcr: input.requiresJcr !== false && input.requiresJcr !== "false",
    updatedBy: user.name,
  };
  if (!data.portal) throw new HttpError(400, "Choose a portal");
  const saved = id ? await prisma.portalSlaRule.update({ where: { id }, data }) : await prisma.portalSlaRule.create({ data });
  await prisma.auditLog.create({ data: { userId: user.id, entity: "PortalSlaRule", entityId: saved.id, action: id ? "UPDATE" : "CREATE", summary: `${saved.portal} SLA saved by ${user.name}` } });
  return saved;
}

export async function listProductsMaster() {
  return prisma.product.findMany({
    where: { active: true },
    include: { company: true, category: true, hp: true, pumpHead: true },
    orderBy: { name: "asc" },
  });
}

export async function saveProductMaster(user: SessionUser, input: Record<string, unknown>, id?: string) {
  if (!user.caps.masterWrite) throw new HttpError(403, "Only an admin can change masters");
  const companyId = String(input.companyId ?? "") || (await prisma.company.findFirst({ where: { code: "PUMPS" } }))?.id;
  if (!companyId) throw new HttpError(400, "Choose a company");
  const data = {
    companyId,
    name: String(input.name ?? "").trim(),
    sku: String(input.sku ?? "").trim().toUpperCase(),
    type: String(input.type ?? "PUMP").trim() || "PUMP",
    categoryId: String(input.categoryId ?? "") || null,
    warrantyMonths: input.warrantyMonths ? Number(input.warrantyMonths) : null,
    active: input.active !== false && input.active !== "false",
    updatedBy: user.name,
  };
  if (!data.name || !data.sku) throw new HttpError(400, "Model name and SKU are required");
  if (input.hpLabel) {
    const hp = await prisma.hpCapacity.upsert({ where: { label: String(input.hpLabel) }, update: {}, create: { label: String(input.hpLabel) } });
    Object.assign(data, { hpId: hp.id });
  }
  if (input.headLabel) {
    const head = await prisma.pumpHead.upsert({ where: { label: String(input.headLabel) }, update: {}, create: { label: String(input.headLabel) } });
    Object.assign(data, { pumpHeadId: head.id });
  }
  if (input.brandName) {
    await prisma.brand.upsert({
      where: { companyId_name: { companyId, name: String(input.brandName) } },
      update: {},
      create: { companyId, name: String(input.brandName) },
    }).catch(() => undefined);
  }
  const saved = id ? await prisma.product.update({ where: { id }, data }) : await prisma.product.create({ data });
  await prisma.auditLog.create({ data: { userId: user.id, entity: "Product", entityId: saved.id, action: id ? "UPDATE" : "CREATE", summary: `${saved.name} saved by ${user.name}` } });
  return saved;
}
