import { getScope } from "@/server/auth";
import { json, readJson } from "@/server/http";
import { prisma } from "@/server/db";
import { updateComplaint } from "@/server/complaints";

export async function POST(req: Request) {
  const { user, scope } = await getScope();
  if (!user?.caps.assign) return json({ error: "You cannot assign" }, 403);
  const body = await readJson(req);
  const open = await prisma.complaint.findMany({
    where: { status: "OPEN", archived: false, ...(scope === "all" ? {} : { companyId: scope }) },
    select: { id: true, ticketNo: true, districtId: true, districtName: true },
    take: 200,
  });
  const engineers = await prisma.engineer.findMany({ where: { active: true, autoAssign: true, ...(scope === "all" ? {} : { companyId: scope }) }, select: { id: true, name: true, districtId: true, kind: true, coverageDistricts: true, coveredDistricts: { select: { districtId: true } } } });
  const load = new Map<string, number>();
  for (const engineer of engineers) {
    load.set(engineer.id, await prisma.complaint.count({ where: { engineerId: engineer.id, status: { in: ["ASSIGNED", "REASSIGNED", "PENDING"] } } }));
  }
  const plan: { ticketNo: string; engineerId: string; engineer: string; district: string }[] = [];
  for (const ticket of open) {
    const pool = engineers.filter((engineer) => !ticket.districtId || engineer.districtId === ticket.districtId || engineer.coveredDistricts.some((row) => row.districtId === ticket.districtId));
    const choices = (pool.length ? pool : engineers).slice().sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0));
    const chosen = choices[0];
    if (!chosen) {
      plan.push({ ticketNo: ticket.ticketNo, engineerId: "", engineer: "No engineer available", district: ticket.districtName ?? "Any" });
      continue;
    }
    plan.push({ ticketNo: ticket.ticketNo, engineerId: chosen.id, engineer: chosen.name, district: ticket.districtName ?? "Any" });
    load.set(chosen.id, (load.get(chosen.id) ?? 0) + 1);
  }
  if (body.apply === true) {
    for (const item of plan) {
      const ticket = open.find((row) => row.ticketNo === item.ticketNo);
      if (ticket && item.engineerId) await updateComplaint(user, scope, ticket.id, { action: "assign", engineerId: item.engineerId });
    }
  }
  return json({ preview: plan, applied: body.apply === true });
}
