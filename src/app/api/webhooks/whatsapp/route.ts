import { handleWhatsAppWebhook } from "@/server/whatsapp";
import { json } from "@/server/http";
import { prisma } from "@/server/db";
import { normalizePhone } from "@/lib/mask";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("hub.verify_token");
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && token === expected) return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return json({ ok: true, ready: Boolean(expected) });
}

export async function POST(req: Request) {
  const payload = await req.json().catch(() => ({}));
  const result = await handleWhatsAppWebhook(payload);
  const media = extractMedia(payload);
  if (media) {
    const complaint = await prisma.complaint.findFirst({ where: { phone: media.phone }, orderBy: { bookDate: "desc" } });
    if (complaint) {
      await prisma.complaintEvent.create({
        data: { complaintId: complaint.id, type: "WHATSAPP", actorName: "WhatsApp", message: `Inbound ${media.kind}${media.caption ? ` · ${media.caption}` : ""}` },
      });
    }
  }
  return json(result);
}

function extractMedia(payload: unknown) {
  const body = payload as { entry?: { changes?: { value?: { messages?: { from?: string; type?: string; image?: { caption?: string }; video?: { caption?: string } }[] } }[] }[] };
  const message = body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!message?.from || (message.type !== "image" && message.type !== "video")) return null;
  return { phone: normalizePhone(message.from), kind: message.type, caption: message.image?.caption || message.video?.caption || "" };
}
