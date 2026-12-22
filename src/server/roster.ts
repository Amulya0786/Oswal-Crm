import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import ExcelJS from "exceljs";
import { prisma } from "./db";
import { HttpError } from "./http";
import { lookupPincode, ensurePlace } from "./pincode";
import { kindFromDesignation, parseRosterRow, roleFromDesignation, ROSTER_COLUMNS, type RosterDraft } from "@/lib/roster";
import type { SessionUser } from "@/lib/types";

function splitList(value: string) {
  return value.split(/[,;/|]/).map((item) => item.trim()).filter(Boolean);
}

async function resolveCoverage(states: string, districts: string) {
  const stateRows = states ? await prisma.state.findMany({ where: { name: { in: splitList(states), mode: "insensitive" } } }) : [];
  const districtRows = districts ? await prisma.district.findMany({ where: { name: { in: splitList(districts), mode: "insensitive" } } }) : [];
  return { stateRows, districtRows };
}

export async function listRoster(kind?: string, user?: SessionUser) {
  const rows = await prisma.engineer.findMany({
    where: {
      mergedIntoId: null,
      ...(kind ? { kind } : {}),
      ...(user?.role === "STATE_HEAD" ? { stateId: { in: user.stateIds.length ? user.stateIds : ["none"] } } : {}),
      ...(user?.role === "AREA_MANAGER" ? { districtId: { in: user.districtIds.length ? user.districtIds : ["none"] } } : {}),
    },
    include: { state: true, district: true, login: { select: { id: true, email: true, role: true, active: true } } },
    orderBy: { name: "asc" },
  });
  const loads = await prisma.complaint.groupBy({
    by: ["engineerId"],
    where: { engineerId: { in: rows.map((row) => row.id) }, status: { in: ["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"] } },
    _count: { _all: true },
  });
  const loadMap = new Map(loads.map((row) => [row.engineerId, row._count._all]));
  const { canonicalDistrictName } = await import("@/lib/india-post-places");
  return rows.map((row) => ({
    ...row,
    district: row.district ? { ...row.district, name: canonicalDistrictName(row.state?.name, row.district.name) || row.district.name } : row.district,
    openLoad: loadMap.get(row.id) ?? 0,
    loginEmail: row.login?.email ?? null,
  }));
}

export async function saveRoster(user: SessionUser, input: Record<string, unknown>, id?: string) {
  if (!user.caps.masterWrite) throw new HttpError(403, "Only an admin can change masters");
  const name = String(input.name ?? "").trim();
  if (name.length < 2) throw new HttpError(400, "Enter the full name");
  const pincode = String(input.pincode ?? input.pincodes ?? "").replace(/\D/g, "").slice(0, 6);
  let stateId = String(input.stateId ?? "") || null;
  let districtId = String(input.districtId ?? "") || null;
  let baseTown = String(input.baseTown ?? "").trim() || null;
  if (pincode) {
    const hit = await lookupPincode(pincode);
    if (!hit) throw new HttpError(400, "Base pincode was not found in India Post");
    const place = await ensurePlace(hit);
    if (stateId && stateId !== place.stateId) throw new HttpError(400, "Pincode does not match the selected State");
    if (districtId && districtId !== place.districtId) throw new HttpError(400, "Pincode does not match the selected District");
    stateId = place.stateId;
    districtId = place.districtId;
    baseTown = baseTown || hit.taluka || hit.offices?.[0] || hit.district;
  }
  const companyId = String(input.companyId ?? "") || (await prisma.company.findFirst({ where: { code: "PUMPS" } }))?.id;
  if (!companyId) throw new HttpError(400, "Choose a company");
  const data = {
    companyId,
    name,
    phone: String(input.phone ?? "").trim() || null,
    email: String(input.email ?? "").trim().toLowerCase() || null,
    employeeCode: String(input.employeeCode ?? "").trim().toUpperCase() || null,
    designation: String(input.designation ?? "").trim() || "Engineer",
    kind: String(input.kind ?? kindFromDesignation(String(input.designation ?? "Engineer"))),
    pincodes: pincode,
    stateId,
    districtId,
    baseTown,
    coverageStates: String(input.coverageStates ?? "").trim(),
    coverageDistricts: String(input.coverageDistricts ?? "").trim(),
    portals: String(input.portals ?? "").trim(),
    brands: String(input.brands ?? "").trim(),
    managerName: String(input.managerName ?? "").trim() || null,
    autoAssign: input.autoAssign !== false && input.autoAssign !== "false",
    active: input.active !== false && input.active !== "false",
    updatedBy: user.name,
  };
  const saved = id ? await prisma.engineer.update({ where: { id }, data }) : await prisma.engineer.create({ data });
  const coverage = await resolveCoverage(data.coverageDistricts ? data.coverageStates : data.coverageStates, data.coverageDistricts);
  await prisma.engineerDistrict.deleteMany({ where: { engineerId: saved.id } });
  if (coverage.districtRows.length) {
    await prisma.engineerDistrict.createMany({ data: coverage.districtRows.map((row) => ({ engineerId: saved.id, districtId: row.id })) });
  }
  await prisma.auditLog.create({
    data: { userId: user.id, entity: "Engineer", entityId: saved.id, action: id ? "UPDATE" : "CREATE", summary: `${saved.name} ${id ? "updated" : "created"} by ${user.name}` },
  });
  return saved;
}

export async function deactivateRoster(user: SessionUser, id: string) {
  if (!user.caps.masterWrite) throw new HttpError(403, "Only an admin can change masters");
  const saved = await prisma.engineer.update({ where: { id }, data: { active: false, autoAssign: false, updatedBy: user.name } });
  await prisma.auditLog.create({ data: { userId: user.id, entity: "Engineer", entityId: id, action: "DEACTIVATE", summary: `${saved.name} deactivated by ${user.name}` } });
  return saved;
}

export async function createStaffLogin(user: SessionUser, engineerId: string) {
  if (!user.caps.masterWrite) throw new HttpError(403, "Only an admin can create a login");
  const staff = await prisma.engineer.findUnique({ where: { id: engineerId }, include: { login: true } });
  if (!staff) throw new HttpError(404, "Staff record not found");
  if (staff.login) return { id: staff.login.id, email: staff.login.email, created: false };
  const role = roleFromDesignation(staff.designation || staff.kind);
  const phone = String(staff.phone ?? "").replace(/\D/g, "").slice(-10);
  let email = (staff.email || "").trim().toLowerCase();
  if (!email && staff.employeeCode) email = `${staff.employeeCode.toLowerCase()}@oswal.local`;
  if (!email && /^[6-9]\d{9}$/.test(phone)) email = `${phone}@oswal.local`;
  if (!email) email = `${staff.id.toLowerCase()}@oswal.local`;
  const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (taken && phone) email = `${phone}.${staff.id.slice(-4).toLowerCase()}@oswal.local`;
  else if (taken) email = `${staff.id.toLowerCase()}@oswal.local`;
  const temporaryPassword = `Oswal${randomBytes(4).toString("hex")}A1`;
  const coverage = await resolveCoverage(staff.coverageStates, staff.coverageDistricts);
  const companies = role === "TECHNICIAN"
    ? await prisma.company.findMany({ where: { active: true }, select: { id: true } })
    : [{ id: staff.companyId }];
  const created = await prisma.user.create({
    data: {
      name: staff.name,
      email,
      passwordHash: await bcrypt.hash(temporaryPassword, 10),
      role,
      phone: staff.phone,
      engineerId: staff.id,
      mustChangePassword: true,
      coveragePortals: staff.portals,
      territoryMode: coverage.districtRows.length ? "DISTRICT" : coverage.stateRows.length > 1 ? "STATE" : "SHARED",
      memberships: { create: (companies.length ? companies : [{ id: staff.companyId }]).map((company) => ({ companyId: company.id })) },
      states: { create: coverage.stateRows.map((row) => ({ stateId: row.id })) },
      districts: { create: coverage.districtRows.map((row) => ({ districtId: row.id })) },
    },
  });
  await prisma.auditLog.create({ data: { userId: user.id, entity: "User", entityId: created.id, action: "CREATE", summary: `CRM login created for ${staff.name}` } });
  return { id: created.id, email: created.email, created: true, temporaryPassword };
}

export async function previewRosterImport(bytes: Buffer) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  const sheet = book.worksheets[0];
  if (!sheet) throw new HttpError(400, "The workbook has no sheet");
  const headers = (sheet.getRow(1).values as unknown[]).slice(1).map((value) => String(value ?? "").trim());
  const missing = ROSTER_COLUMNS.filter((column) => !headers.some((header) => header.toLowerCase() === column.toLowerCase()));
  if (missing.length) throw new HttpError(400, `Template is missing: ${missing.join(", ")}`);
  const rows: RosterDraft[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const record: Record<string, unknown> = {};
    headers.forEach((header, offset) => { record[header] = row.getCell(offset + 1).text; });
    if (Object.values(record).every((value) => !String(value ?? "").trim())) return;
    rows.push(parseRosterRow(record, index));
  });
  return { columns: ROSTER_COLUMNS, rows, valid: rows.filter((row) => !row.errors.length).length, invalid: rows.filter((row) => row.errors.length).length };
}

export async function commitRosterImport(user: SessionUser, rows: RosterDraft[]) {
  if (!user.caps.masterWrite) throw new HttpError(403, "Only an admin can change masters");
  let saved = 0;
  const errors: { rowNumber: number; error: string }[] = [];
  for (const row of rows) {
    if (row.errors.length) {
      errors.push({ rowNumber: row.rowNumber, error: row.errors.join("; ") });
      continue;
    }
    try {
      const existing = await prisma.engineer.findUnique({ where: { employeeCode: row.employeeCode } });
      await saveRoster(user, { ...row, pincode: row.pincode, kind: kindFromDesignation(row.designation) }, existing?.id);
      saved++;
    } catch (error) {
      errors.push({ rowNumber: row.rowNumber, error: error instanceof Error ? error.message : "Could not save" });
    }
  }
  return { saved, errors };
}

export async function rosterTemplate() {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Field staff");
  sheet.addRow([...ROSTER_COLUMNS]);
  sheet.addRow(["Sanjay Sharma", "EMP-1001", "State Head", "9811100100", "sanjay@oswal.example", "132001", "Haryana, Punjab", "Karnal, Ambala", "MSEDCL, HAREDA", "Oswal", "Admin", "Yes"]);
  return book.xlsx.writeBuffer();
}
