import { getScope, rejectTemporaryPassword } from "@/server/auth";
import { fail, json, readJson } from "@/server/http";
import { checkIn, earnings, fieldClose, fieldVisitDetail, fieldVisits, issueCloseOtp, todayVisits } from "@/server/field";
import { respondToOffer } from "@/server/assignment";
import { updateComplaint } from "@/server/complaints";
import { prisma } from "@/server/db";

async function actor() {
  const { user } = await getScope();
  return user;
}

export async function GET(req: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    const user = await actor();
    if (!user) return json({ error: "Sign in" }, 401);
    rejectTemporaryPassword(user);
    const { slug } = await context.params;
    if (slug[0] === "today") return json({ visits: await todayVisits(user) });
    if (slug[0] === "visits") {
      const tab = new URL(req.url).searchParams.get("tab");
      const safe = tab === "hold" || tab === "done" ? tab : "open";
      return json({ visits: await fieldVisits(user, safe) });
    }
    if (slug[0] === "visit" && slug[1]) return json(await fieldVisitDetail(user, slug[1]));
    if (slug[0] === "earnings") return json(await earnings(user));
    if (slug[0] === "parts") return json({ parts: await prisma.sparePart.findMany({ where: { active: true }, orderBy: { name: "asc" }, take: 200 }) });
    return json({ error: "Not found" }, 404);
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    const user = await actor();
    if (!user) return json({ error: "Sign in" }, 401);
    rejectTemporaryPassword(user);
    const { slug } = await context.params;
    const idem = req.headers.get("idempotency-key");
    if (idem) {
      const saved = await prisma.appSetting.findUnique({ where: { key: `sync:${idem}` } });
      if (saved) return json(JSON.parse(saved.value));
    }
    const body = await readJson(req);
    const remember = async (payload: unknown) => {
      if (idem) await prisma.appSetting.upsert({ where: { key: `sync:${idem}` }, create: { key: `sync:${idem}`, value: JSON.stringify(payload) }, update: { value: JSON.stringify(payload) } });
      return json(payload);
    };
    if (slug[0] === "serial" && user.engineerId) {
      await prisma.complaint.updateMany({ where: { id: String(body.complaintId), engineerId: user.engineerId }, data: { serialNo: String(body.serial ?? "").slice(0, 40) } });
      return json({ ok: true });
    }
    if (slug[0] === "respond") {
      if (!user.engineerId) return json({ error: "Technician login required" }, 403);
      return json(await respondToOffer(user.engineerId, String(body.complaintId), body.decision === "reject" ? "reject" : "accept", body.reason ? String(body.reason) : null));
    }
    if (slug[0] === "checkin") return remember(await checkIn(user, String(body.complaintId), body.kind === "ARRIVE" ? "ARRIVE" : "START", body.lat, body.lng));
    if (slug[0] === "note" || slug[0] === "jcr") {
      const complaint = await prisma.complaint.findFirst({ where: { id: String(body.complaintId), ...(user.engineerId ? { engineerId: user.engineerId } : {}) } });
      if (!complaint) return json({ error: "Visit not found" }, 404);
      const message = String(body.note ?? body.jcr ?? "").slice(0, 500);
      if (!message) return json({ error: "Add a note" }, 400);
      await prisma.complaintEvent.create({ data: { complaintId: complaint.id, actorId: user.id, actorName: user.name, type: slug[0] === "jcr" ? "JCR" : "NOTE", message } });
      return remember({ ok: true });
    }
    if (slug[0] === "otp") return json(await issueCloseOtp(user, String(body.complaintId)));
    if (slug[0] === "close") return json(await fieldClose(user, String(body.complaintId), body));
    if (slug[0] === "spare") {
      const complaint = await prisma.complaint.findFirst({ where: { id: String(body.complaintId), ...(user.engineerId ? { engineerId: user.engineerId } : {}) } });
      if (!complaint) return json({ error: "Visit not found" }, 404);
      const partName = String(body.partName ?? "").trim().slice(0, 80);
      if (!partName) return json({ error: "Name the spare part" }, 400);
      await prisma.spareRequest.create({ data: { complaintId: complaint.id, partName, qty: Math.max(1, Number(body.qty) || 1), status: "REQUESTED" } });
      return remember({ ok: true });
    }
    if (slug[0] === "hold") {
      const complaint = await prisma.complaint.findUnique({ where: { id: String(body.complaintId) } });
      if (!complaint) return json({ error: "Visit not found" }, 404);
      return json(await updateComplaint(user, complaint.companyId, complaint.id, { action: "hold", holdReason: body.reason }));
    }
    if (slug[0] === "ping") {
      if (!user.engineerId) return json({ error: "Technician login required" }, 403);
      await prisma.techPing.create({ data: { engineerId: user.engineerId, lat: Number(body.lat), lng: Number(body.lng) } });
      return json({ ok: true });
    }
    return json({ error: "Not found" }, 404);
  } catch (error) {
    return fail(error);
  }
}
