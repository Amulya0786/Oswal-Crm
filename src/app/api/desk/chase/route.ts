import { getScope } from "@/server/auth";
import { json, readJson } from "@/server/http";
import { prisma } from "@/server/db";
import { canSee } from "@/server/scope";

export async function POST(req: Request) {
  const { user, scope } = await getScope();
  if (!user) return json({ error: "Sign in required" }, 401);
  if (user.role === "CALL_CENTRE") return json({ error: "Call centre bookings stay on the phone. WhatsApp chase is not available." }, 403);
  const body = await readJson(req);
  const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 50) : [];
  const rows = await prisma.complaint.findMany({ where: { id: { in: ids } }, select: { id: true, ticketNo: true, engineerId: true, assignedName: true, companyId: true, status: true, stateId: true, districtId: true, createdById: true, brandId: true, portal: true } });
  const allowed = rows.filter((row) => canSee(user, scope, row));
  const groups = new Map<string, { engineer: string; tickets: string[] }>();
  for (const row of allowed) {
    const key = row.engineerId ?? "unassigned";
    const group = groups.get(key) ?? { engineer: row.assignedName ?? "Unassigned", tickets: [] };
    group.tickets.push(row.ticketNo);
    groups.set(key, group);
    await prisma.complaintEvent.create({ data: { complaintId: row.id, actorId: user.id, actorName: user.name, type: "NUDGE", message: `Chase engineer nudge for ${row.assignedName ?? "unassigned"}` } });
  }
  const messages = [...groups.values()].map((group) => ({
    engineer: group.engineer,
    text: `Oswal: please update ${group.tickets.join(", ")}`,
    wa: `https://wa.me/?text=${encodeURIComponent(`Oswal: please update ${group.tickets.join(", ")}`)}`,
  }));
  return json({ ok: true, messages });
}
