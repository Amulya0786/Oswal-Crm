import { getScope } from "@/server/auth";
import { json, readJson } from "@/server/http";
import { prisma } from "@/server/db";
import { updateComplaint } from "@/server/complaints";
import { canSee } from "@/server/scope";
import { groupBalancePlan, planDistrictBalance } from "@/lib/auto-balance-plan";
import { canonicalDistrictName } from "@/lib/india-post-places";
import { engineerStats } from "@/server/assignment";

export async function POST(req: Request) {
  const { user, scope } = await getScope();
  if (!user?.caps.assign) return json({ error: "You cannot assign" }, 403);
  const body = await readJson(req);
  const open = await prisma.complaint.findMany({
    where: {
      status: "OPEN",
      archived: false,
      ...(scope === "all" ? {} : { companyId: scope }),
      ...(user.role === "ADMIN" ? {} : { companyId: { in: user.companyIds } }),
      ...(user.role === "STATE_HEAD" ? { stateId: { in: user.stateIds } } : {}),
    },
    select: { id: true, ticketNo: true, districtId: true, districtName: true, stateId: true, stateName: true, companyId: true, engineerId: true, createdById: true, brandId: true, portal: true },
    take: 200,
  });
  const visible = open.filter((row) => canSee(user, scope, row));
  const stateIds = [...new Set(visible.map((row) => row.stateId).filter((id): id is string => Boolean(id)))];
  const engineers = await prisma.engineer.findMany({
    where: {
      active: true,
      autoAssign: true,
      ...(stateIds.length ? { stateId: { in: stateIds } } : { id: "none" }),
      ...(user.role === "ADMIN" ? {} : { companyId: { in: user.companyIds } }),
    },
    select: { id: true, name: true, districtId: true, stateId: true, coveredDistricts: { select: { districtId: true } } },
  });
  const stats = await engineerStats();
  const load = stats.open;
  const plan = planDistrictBalance(
    visible.map((row) => ({
      id: row.id,
      ticketNo: row.ticketNo,
      districtId: row.districtId,
      districtName: canonicalDistrictName(row.stateName, row.districtName) || row.districtName,
      stateId: row.stateId,
    })),
    engineers.map((engineer) => ({
      id: engineer.id,
      name: engineer.name,
      districtId: engineer.districtId,
      stateId: engineer.stateId,
      coveredDistrictIds: engineer.coveredDistricts.map((row) => row.districtId),
      openCount: load.get(engineer.id) ?? 0,
    })),
  );
  if (body.apply === true) {
    for (const item of plan) {
      const ticket = visible.find((row) => row.ticketNo === item.ticketNo);
      if (ticket && item.engineerId) await updateComplaint(user, scope, ticket.id, { action: "assign", engineerId: item.engineerId });
    }
  }
  return json({ preview: plan, groups: groupBalancePlan(plan), applied: body.apply === true });
}
