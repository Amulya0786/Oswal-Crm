import { prisma } from "@/server/db";
import { json } from "@/server/http";
import { normalizePhone } from "@/lib/mask";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const phone = normalizePhone(String(body.phone ?? body.From ?? body.CallFrom ?? body.caller ?? ""));
  const recording = String(body.recordingUrl ?? body.RecordingUrl ?? body.recording ?? "");
  const direction = String(body.direction ?? body.Direction ?? "inbound");
  if (!phone) return json({ ok: true, ignored: true });
  const complaint = await prisma.complaint.findFirst({ where: { phone }, orderBy: { bookDate: "desc" } });
  if (!complaint) return json({ ok: true, matched: false, phone });
  await prisma.complaintEvent.create({
    data: {
      complaintId: complaint.id,
      type: "CALL",
      actorName: "Telephony",
      message: `${direction} call${recording ? ` · recording ${recording}` : ""}`,
      meta: recording || null,
    },
  });
  return json({ ok: true, matched: true, ticketNo: complaint.ticketNo });
}
