import { saveObject } from "./storage";
import { prisma } from "./db";
import { HttpError } from "./http";
import { updateComplaint } from "./complaints";
import { notifyWhatsAppEvent } from "./whatsapp";
import { DEFAULT_PROOF, validateProof } from "@/lib/phase3";
import { decidePortalClosure } from "@/lib/portal-closure";
import { isPortalTicket } from "@/lib/portal";
import { whatsAppMode } from "./whatsapp";
import type { SessionUser } from "@/lib/types";
import { kolkataYmd } from "@/lib/time";

function requireTech(user: SessionUser) {
  if (user.role !== "TECHNICIAN" || !user.engineerId) throw new HttpError(403, "This action is for a technician login");
  return user.engineerId;
}

const VISIT_SELECT = {
  id: true, ticketNo: true, customerName: true, phone: true, address: true, districtName: true, stateName: true, areaName: true, pincode: true,
  status: true, scheduleDate: true, productDetails: true, serialPending: true, lat: true, lng: true, natureText: true,
  slaDueAt: true, portal: true, customerId: true, holdReason: true,
} as const;

export async function todayVisits(user: SessionUser) {
  return fieldVisits(user, "open");
}

export async function fieldVisits(user: SessionUser, tab: "open" | "hold" | "done" = "open") {
  if (!user.engineerId) return [];
  const status = tab === "hold"
    ? ["PENDING"]
    : tab === "done"
      ? ["CLOSED", "CLOSED_UNVERIFIED", "HAPPY_CALLING", "PENDING_CLOSURE"]
      : ["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"];
  return prisma.complaint.findMany({
    where: { engineerId: user.engineerId, status: { in: status } },
    orderBy: [{ districtName: "asc" }, { slaDueAt: "asc" }],
    take: 200,
    select: VISIT_SELECT,
  });
}

export async function fieldVisitDetail(user: SessionUser, complaintId: string) {
  if (!user.engineerId) throw new HttpError(403, "Technician login required");
  const visit = await prisma.complaint.findFirst({
    where: { id: complaintId, engineerId: user.engineerId },
    select: { ...VISIT_SELECT, serialNo: true, problemNote: true },
  });
  if (!visit) throw new HttpError(404, "That visit is not on your list");
  const history = await prisma.complaint.findMany({
    where: { phone: visit.phone, id: { not: visit.id } },
    orderBy: { bookDate: "desc" },
    take: 12,
    select: { ticketNo: true, status: true, bookDate: true, natureText: true, districtName: true },
  });
  return { visit, history };
}

export async function checkIn(user: SessionUser, complaintId: string, kind: "START" | "ARRIVE", lat?: number | null, lng?: number | null) {
  const engineerId = requireTech(user);
  const complaint = await prisma.complaint.findFirst({ where: { id: complaintId, engineerId } });
  if (!complaint) throw new HttpError(404, "That visit is not on your list");
  await prisma.visitCheck.create({ data: { complaintId, engineerId, kind, lat: lat ?? null, lng: lng ?? null } });
  if (lat != null && lng != null) {
    await prisma.techPing.create({ data: { engineerId, lat, lng } });
    await prisma.complaint.update({ where: { id: complaintId }, data: { lat, lng } });
  }
  await prisma.complaintEvent.create({
    data: { complaintId, actorId: user.id, actorName: user.name, type: kind === "ARRIVE" ? "ARRIVED" : "VISIT", message: kind === "ARRIVE" ? "Arrived on site" : "Started travel" },
  });
  return { ok: true };
}

export async function saveMedia(complaintId: string, kind: string, dataUrl: string | null | undefined, note?: string | null) {
  if (!dataUrl) return;
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return;
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > 1_500_000) throw new HttpError(400, "Photo is larger than 1.5 MB");
  const ext = match[1].includes("png") ? "png" : "jpg";
  const file = `uploads/${complaintId}-${kind}-${Date.now()}.${ext}`;
  await saveObject(file, bytes, match[1]);
  await prisma.fieldMedia.create({ data: { complaintId, kind, path: file, note: note ?? null } });
}

export async function issueCloseOtp(user: SessionUser, complaintId: string) {
  const engineerId = requireTech(user);
  const complaint = await prisma.complaint.findFirst({ where: { id: complaintId, engineerId } });
  if (!complaint) throw new HttpError(404, "That visit is not on your list");
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await prisma.otpChallenge.create({
    data: { phone: complaint.phone, ticketNo: complaint.ticketNo, code, purpose: "CLOSE", expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  });
  await notifyWhatsAppEvent("CLOSE_OTP", {
    phone: complaint.phone,
    companyId: complaint.companyId,
    complaintId: complaint.id,
    vars: { ticketNo: complaint.ticketNo, otp: code, customerName: complaint.customerName },
  });
  const channel = whatsAppMode();
  const delivered = channel !== "log";
  return {
    ok: true,
    delivered,
    channel,
    reason: delivered ? undefined : "WhatsApp is not configured, and there is no SMS provider. The OTP is stored for verification and was not sent to the farmer.",
    devCode: process.env.SHOW_DEV_OTP === "1" ? code : undefined,
  };
}

function whatsAppConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN || process.env.WHATSAPP_BSP_KEY || process.env.GUPSHUP_API_KEY);
}

export async function fieldClose(user: SessionUser, complaintId: string, input: {
  otp?: string | null;
  problemText?: string | null;
  solutionText?: string | null;
  serialNo?: string | null;
  nameplate?: string | null;
  before?: string | null;
  after?: string | null;
  site?: string | null;
  signature?: string | null;
  lat?: number | null;
  lng?: number | null;
  spares?: { partId?: string | null; name?: string | null; qty?: number }[];
}) {
  const engineerId = requireTech(user);
  const complaint = await prisma.complaint.findFirst({ where: { id: complaintId, engineerId } });
  if (!complaint) throw new HttpError(404, "That visit is not on your list");
  const rule = await prisma.proofRule.findUnique({ where: { callType: complaint.callType } });
  const policy = rule ? { requirePhoto: rule.requirePhoto, requireIdentity: rule.requireIdentity, requireGps: rule.requireGps, maxKm: rule.maxKm } : { ...DEFAULT_PROOF, maxKm: Number(process.env.GPS_MAX_KM ?? DEFAULT_PROOF.maxKm) };
  const photos = [input.before, input.after, input.site, input.nameplate].filter(Boolean).length;
  const proof = validateProof({
    photos,
    signature: Boolean(input.signature),
    otp: Boolean(input.otp),
    lat: input.lat,
    lng: input.lng,
    customerLat: complaint.lat,
    customerLng: complaint.lng,
  }, policy);
  let otpVerified = false;
  if (input.otp) {
    const challenge = await prisma.otpChallenge.findFirst({
      where: { phone: complaint.phone, ticketNo: complaint.ticketNo, purpose: "CLOSE", used: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    if (!challenge || challenge.code !== String(input.otp)) throw new HttpError(401, "Customer OTP is wrong or expired");
    await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { used: true } });
    otpVerified = true;
  }
  const proofFiles = await prisma.fieldMedia.findMany({ where: { complaintId }, select: { kind: true } });
  const kinds = new Set(proofFiles.map((file) => file.kind.toUpperCase()));
  const portalDecision = decidePortalClosure({
    portal: complaint.portal,
    channel: "field",
    photos,
    otpVerified,
    hasVideo: kinds.has("SITE_VIDEO") || Boolean(complaint.msedclVideoUrl),
    hasJcr: kinds.has("JCR"),
    lat: input.lat,
    lng: input.lng,
    siteLat: complaint.lat,
    siteLng: complaint.lng,
  });
  if (!isPortalTicket(complaint.portal) && !proof.ok) throw new HttpError(400, `Closing needs ${proof.missing.join(", ")}`);
  if (input.nameplate) await saveMedia(complaintId, "NAMEPLATE", input.nameplate);
  await saveMedia(complaintId, "BEFORE", input.before);
  await saveMedia(complaintId, "AFTER", input.after);
  await saveMedia(complaintId, "SITE", input.site, "Site photo");
  await saveMedia(complaintId, "SIGNATURE", input.signature, "Customer signature");
  for (const spare of input.spares ?? []) {
    const name = spare.name?.trim();
    if (!name && !spare.partId) continue;
    const part = spare.partId ? await prisma.sparePart.findUnique({ where: { id: spare.partId } }) : null;
    await prisma.spareRequest.create({ data: { complaintId, partName: part?.name || name || "Spare", qty: Math.max(1, Number(spare.qty) || 1), status: "USED" } });
  }
  const closed = await updateComplaint(user, complaint.companyId, complaintId, {
    action: "close",
    problemText: input.problemText || (portalDecision.kind === "pending" ? "Site closure requested" : input.problemText),
    solutionText: input.solutionText || (portalDecision.kind === "pending" ? "Waiting for proof or approval" : input.solutionText),
    serialNo: input.serialNo,
    nameplateCaptured: Boolean(input.nameplate),
    fieldProof: portalDecision.kind === "close",
    pendingReason: portalDecision.kind === "pending" ? portalDecision.reason : null,
    gpsSiteUnknown: portalDecision.kind === "close" ? portalDecision.siteUnpinned : false,
  });
  const distanceKm = portalDecision.kind === "close" && portalDecision.distanceM != null ? Math.round(portalDecision.distanceM / 100) / 10 : proof.distanceKm;
  await prisma.complaint.update({
    where: { id: complaintId },
    data: {
      closeLat: input.lat ?? null,
      closeLng: input.lng ?? null,
      closeDistanceKm: distanceKm,
      gpsFar: portalDecision.kind === "close" ? false : proof.gpsFar,
      gpsSiteUnknown: portalDecision.kind === "close" && portalDecision.siteUnpinned,
    },
  });
  if (proof.gpsFar) {
    await prisma.complaintEvent.create({
      data: { complaintId, actorName: user.name, type: "PROOF", message: `GPS is ${proof.distanceKm} km from the customer pin` },
    });
  }
  return closed;
}

export async function earnings(user: SessionUser) {
  if (!user.engineerId) return { visits: 0, rate: Number(process.env.VISIT_RATE ?? 0), amount: 0 };
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const rows = await prisma.complaint.groupBy({
    by: ["callType"],
    where: { engineerId: user.engineerId, status: { in: ["CLOSED", "HAPPY_CALLING"] }, closedAt: { gte: start } },
    _count: true,
  });
  const settings = await prisma.appSetting.findMany({ where: { key: { startsWith: "VISIT_RATE_" } } });
  const rates = new Map(settings.map((row) => [row.key.replace("VISIT_RATE_", ""), Number(row.value) || 0]));
  const fallback = Number(process.env.VISIT_RATE ?? 0);
  let amount = 0;
  let visits = 0;
  for (const row of rows) {
    visits += row._count;
    amount += row._count * (rates.get(row.callType) ?? fallback);
  }
  return { visits, rate: fallback, amount };
}
