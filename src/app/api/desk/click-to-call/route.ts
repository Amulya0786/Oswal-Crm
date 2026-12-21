import { getScope } from "@/server/auth";
import { json, readJson } from "@/server/http";
import { prisma } from "@/server/db";
import { readIntegrationConfig, telephonyReady } from "@/server/integrations";
import { normalizePhone } from "@/lib/mask";

export async function POST(req: Request) {
  const { user } = await getScope();
  if (!user) return json({ error: "Sign in required" }, 401);
  const body = await readJson(req);
  const phone = normalizePhone(String(body.phone ?? ""));
  const complaintId = String(body.complaintId ?? "");
  if (!phone) return json({ error: "Phone required" }, 400);
  const config = await readIntegrationConfig();
  if (!telephonyReady(config)) {
    return json({ ok: true, mode: "tel", href: `tel:${phone}`, hint: "Cloud telephony is not connected yet. The call opens on this device." });
  }
  if (complaintId) {
    await prisma.complaintEvent.create({
      data: { complaintId, type: "CALL", actorName: user.name, message: `Click-to-call started via ${config.telephonyProvider}` },
    });
  }
  return json({ ok: true, mode: "provider", provider: config.telephonyProvider, phone });
}
