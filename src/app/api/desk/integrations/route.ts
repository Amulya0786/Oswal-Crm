import { getScope } from "@/server/auth";
import { json, readJson } from "@/server/http";
import { publicIntegrationStatus, saveIntegrationConfig } from "@/server/integrations";
import { reportError } from "@/server/monitor";

export async function GET() {
  const { user } = await getScope();
  if (!user || !user.caps.settings) return json({ error: "Settings access required" }, 403);
  return json(await publicIntegrationStatus());
}

export async function POST(req: Request) {
  const { user } = await getScope();
  if (!user || !user.caps.settings) return json({ error: "Settings access required" }, 403);
  const body = await readJson(req);
  if (body.action === "sentry-test") {
    if (!process.env.SENTRY_DSN) return json({ ok: true, sent: false, detail: "SENTRY_DSN is not set. Monitoring stays off." });
    await reportError(new Error("Oswal CRM Sentry test event"), "integrations-test");
    return json({ ok: true, sent: true });
  }
  return json(await saveIntegrationConfig(body));
}
