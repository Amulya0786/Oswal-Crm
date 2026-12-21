import { prisma } from "./db";

export type IntegrationConfig = {
  whatsappProvider: "meta" | "wati" | "interakt";
  whatsappToken?: string;
  whatsappPhoneId?: string;
  telephonyProvider: "exotel" | "knowlarity" | "ozonetel";
  telephonyKey?: string;
  telephonySid?: string;
};

const KEY = "integrations";

function mask(value?: string | null) {
  if (!value) return "";
  if (value.length <= 4) return "••••";
  return `••••${value.slice(-4)}`;
}

export async function readIntegrationConfig(): Promise<IntegrationConfig> {
  const saved = await prisma.appSetting.findUnique({ where: { key: KEY } }).catch(() => null);
  let stored: Partial<IntegrationConfig> = {};
  if (saved) {
    try { stored = JSON.parse(saved.value) as Partial<IntegrationConfig>; } catch { stored = {}; }
  }
  return {
    whatsappProvider: stored.whatsappProvider ?? "meta",
    whatsappToken: stored.whatsappToken || process.env.WHATSAPP_TOKEN || process.env.WATI_TOKEN || process.env.INTERAKT_API_KEY || "",
    whatsappPhoneId: stored.whatsappPhoneId || process.env.WHATSAPP_PHONE_ID || "",
    telephonyProvider: stored.telephonyProvider ?? "exotel",
    telephonyKey: stored.telephonyKey || process.env.EXOTEL_API_KEY || process.env.KNOWLARITY_API_KEY || process.env.OZONETEL_API_KEY || "",
    telephonySid: stored.telephonySid || process.env.EXOTEL_SID || "",
  };
}

export async function publicIntegrationStatus() {
  const config = await readIntegrationConfig();
  return {
    whatsapp: {
      provider: config.whatsappProvider,
      connected: Boolean(config.whatsappToken),
      token: mask(config.whatsappToken),
      phoneId: mask(config.whatsappPhoneId),
      webhook: "/api/webhooks/whatsapp",
    },
    telephony: {
      provider: config.telephonyProvider,
      connected: Boolean(config.telephonyKey),
      key: mask(config.telephonyKey),
      sid: mask(config.telephonySid),
      webhook: "/api/webhooks/telephony",
    },
    sentry: {
      connected: Boolean(process.env.SENTRY_DSN),
      dsn: process.env.SENTRY_DSN ? "••••set" : "",
    },
  };
}

export async function saveIntegrationConfig(input: Record<string, unknown>) {
  const current = await readIntegrationConfig();
  const next: IntegrationConfig = {
    whatsappProvider: input.whatsappProvider === "wati" || input.whatsappProvider === "interakt" ? input.whatsappProvider : "meta",
    whatsappToken: typeof input.whatsappToken === "string" && input.whatsappToken && !input.whatsappToken.startsWith("••••") ? input.whatsappToken : current.whatsappToken,
    whatsappPhoneId: typeof input.whatsappPhoneId === "string" && input.whatsappPhoneId && !input.whatsappPhoneId.startsWith("••••") ? input.whatsappPhoneId : current.whatsappPhoneId,
    telephonyProvider: input.telephonyProvider === "knowlarity" || input.telephonyProvider === "ozonetel" ? input.telephonyProvider : "exotel",
    telephonyKey: typeof input.telephonyKey === "string" && input.telephonyKey && !input.telephonyKey.startsWith("••••") ? input.telephonyKey : current.telephonyKey,
    telephonySid: typeof input.telephonySid === "string" && input.telephonySid && !input.telephonySid.startsWith("••••") ? input.telephonySid : current.telephonySid,
  };
  await prisma.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: JSON.stringify(next) }, update: { value: JSON.stringify(next) } });
  return publicIntegrationStatus();
}

export function telephonyReady(config: IntegrationConfig) {
  return Boolean(config.telephonyKey);
}
