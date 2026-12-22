import { getScope } from "@/server/auth";
import { json } from "@/server/http";
import { prisma } from "@/server/db";
import { saveObject } from "@/server/storage";

export async function POST(req: Request) {
  const { user } = await getScope();
  if (!user) return json({ error: "Sign in" }, 401);
  const form = await req.formData();
  const file = form.get("file");
  const slot = String(form.get("slot") ?? "SITE");
  const complaintId = String(form.get("complaintId") ?? "");
  if (!(file instanceof File)) return json({ error: "Choose a file" }, 400);
  const complaint = await prisma.complaint.findFirst({
    where: user.role === "TECHNICIAN" ? { id: complaintId, engineerId: user.engineerId ?? "none" } : { id: complaintId },
  });
  if (!complaint) return json({ error: "Visit not found" }, 404);
  const limit = slot === "SITE_VIDEO" ? 20_000_000 : 5_000_000;
  if (file.size > limit) return json({ error: "File is too large" }, 400);
  const stored = `uploads/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "")}`;
  await saveObject(stored, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream");
  const note = String(form.get("note") ?? "").slice(0, 240) || file.name;
  const media = await prisma.fieldMedia.create({ data: { complaintId: complaint.id, kind: slot, path: stored, note } });
  await prisma.complaintEvent.create({ data: { complaintId: complaint.id, actorId: user.id, actorName: user.name, type: "PROOF", message: note } });
  return json({ media });
}
