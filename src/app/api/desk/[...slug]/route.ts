import { loadObject, saveObject, signedObjectUrl } from "@/server/storage";
import { isImageSlot } from "@/lib/image-slots";
import { storeZip } from "@/lib/store-zip";
import { getScope, importTokenOk, rejectTemporaryPassword, userForImport } from "@/server/auth";
import { fail, json, readJson } from "@/server/http";
import { prisma, getVersion } from "@/server/db";
import { createComplaint, updateComplaint, bulkUpdate, getComplaint } from "@/server/complaints";
import { suggestTechnicians } from "@/server/assignment";
import { listMaster, masterDef, masterOptions, saveMaster, deleteMaster } from "@/server/masters";
import { previewImport, commitImport } from "@/server/importer";
import { enqueueExport } from "@/server/exports";
import { filtersFromRecord } from "@/server/scope";
import { listComplaints } from "@/server/query";
import { release3 } from "@/server/release3";
import { runEscalation, runSummary } from "@/server/jobs";
import { classifyDuplicates } from "@/lib/duplicates";
import { findCustomer, loadCustomerHistory, mergeCustomers } from "@/server/link";
import { loadScorecards, scorecardPdf, scorecardWorkbook } from "@/server/scorecard";
import { askTickets, bookingHint, dailyAiSummary, fixHints, summariseComplaint } from "@/server/ai";
import { storeAudio, transcribe } from "@/server/speech";
import { DEFAULT_SLABS, DEFAULT_WEIGHTS, incentiveFor, performanceScore } from "@/lib/phase3";
import { issueReportKey } from "@/lib/report-key";
import { normalizePhone, displayPhone } from "@/lib/mask";
import { normaliseSerial } from "@/lib/quality";
import { passwordProblem } from "@/lib/password";
import { complaintIsClosed } from "@/lib/open-mobile";
import { complaintsForMobile } from "@/server/open-mobile";

async function actor() {
  const { user, scope } = await getScope();
  if (!user) return null;
  return { user, scope };
}

export async function GET(req: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    const { slug } = await context.params;
    return await route("GET", slug, req);
  } catch (error) {
    return fail(error);
  }
}
export async function POST(req: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    const { slug } = await context.params;
    return await route("POST", slug, req);
  } catch (error) {
    return fail(error);
  }
}
export async function PATCH(req: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    const { slug } = await context.params;
    return await route("PATCH", slug, req);
  } catch (error) {
    return fail(error);
  }
}
export async function DELETE(req: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    const { slug } = await context.params;
    return await route("DELETE", slug, req);
  } catch (error) {
    return fail(error);
  }
}

async function route(method: string, slug: string[], req: Request) {
  const url = new URL(req.url);
  const [head, id, extra] = slug;
  const presentedImportToken = req.headers.get("x-import-token");
  if (head === "import" && presentedImportToken && !importTokenOk(presentedImportToken)) {
    return json({ error: "Bad import token" }, 401);
  }
  const viaImportToken = head === "import" && importTokenOk(presentedImportToken);
  const session = (await actor()) ?? (viaImportToken ? await userForImport() : null);
  if (!session) return json({ error: "Sign in" }, 401);
  if (!viaImportToken) rejectTemporaryPassword(session.user);
  const { user, scope } = session;
  const handled = await release3(method, head, id, user, req, url);
  if (handled) return handled;

  if (method === "GET" && head === "live") {
    return Response.json({ version: await getVersion() }, { headers: { "Cache-Control": "no-store" } });
  }

  if (method === "GET" && head === "performance") {
    if (!user.caps.analytics) return json({ error: "You cannot open technician scores" }, 403);
    const engineers = await prisma.engineer.findMany({ where: { active: true }, orderBy: { name: "asc" }, take: 200 });
    const rows = [];
    for (const engineer of engineers) {
      const [assigned, closures, repeats, reopened, proofOk, feedback] = await Promise.all([
        prisma.complaint.count({ where: { engineerId: engineer.id, excludeFromMis: false } }),
        prisma.complaint.count({ where: { engineerId: engineer.id, status: { in: ["CLOSED", "HAPPY_CALLING"] }, excludeFromMis: false } }),
        prisma.complaint.count({ where: { engineerId: engineer.id, repeatWindow: 30, excludeFromMis: false } }),
        prisma.complaint.count({ where: { engineerId: engineer.id, repeatWindow: 30, excludeFromMis: false, closedAt: { not: null } } }),
        prisma.complaint.count({ where: { engineerId: engineer.id, status: { in: ["CLOSED", "HAPPY_CALLING"] }, gpsFar: false, feedbackPending: false } }),
        prisma.complaint.aggregate({ where: { engineerId: engineer.id, happyRating: { not: null } }, _avg: { happyRating: true } }),
      ]);
      const scored = performanceScore({
        closures, assigned, tatHours: null, slaHours: 48, repeats, feedback: feedback._avg.happyRating, proofOk, closed: closures, reopened,
      });
      rows.push({ name: engineer.name, closures, score: scored.score, incentive: incentiveFor(scored.score, DEFAULT_SLABS), ...scored.parts });
    }
    rows.sort((a, b) => b.score - a.score);
    return json({ rows, weights: DEFAULT_WEIGHTS, slabs: DEFAULT_SLABS });
  }

  if (method === "POST" && head === "portal-rules") {
    if (!user.caps.masterWrite) return json({ error: "Admins only" }, 403);
    const body = await readJson(req);
    const portal = String(body.portal ?? "");
    const stateName = String(body.stateName ?? "").trim();
    const slaDays = Number(body.slaDays);
    const graceDays = Number(body.graceDays);
    const approachDays = Number(body.approachDays);
    const penaltyPerDay = Number(body.penaltyPerDay);
    if (!portal || ![slaDays, graceDays, approachDays, penaltyPerDay].every((n) => Number.isInteger(n) && n >= 0) || slaDays < 1) {
      return json({ error: "Enter whole numbers for the SLA rule" }, 400);
    }
    const saved = await prisma.portalSlaRule.upsert({
      where: { portal_stateName: { portal, stateName } },
      create: { portal, stateName, slaDays, graceDays, approachDays, penaltyPerDay },
      update: { slaDays, graceDays, approachDays, penaltyPerDay },
    });
    return json(saved);
  }
  if (method === "POST" && head === "portal-reconcile") {
    if (!user.caps.close && !user.caps.note) return json({ error: "You cannot mark a portal closed" }, 403);
    const body = await readJson(req);
    const ids = Array.isArray(body.ids) ? body.ids.map((id: unknown) => String(id)).slice(0, 200) : [];
    if (!ids.length) return json({ error: "Choose tickets" }, 400);
    const updated = await prisma.complaint.updateMany({
      where: { id: { in: ids }, status: { in: ["CLOSED", "CLOSED_UNVERIFIED", "HAPPY_CALLING"] } },
      data: { portalStatus: "Closed" },
    });
    await prisma.auditLog.create({
      data: { userId: user.id, entity: "Complaint", action: "PORTAL_CLOSED", summary: `Marked ${updated.count} tickets portal-closed` },
    });
    return json({ updated: updated.count });
  }

  if (method === "GET" && head === "proof") return json({ rules: await prisma.proofRule.findMany() });
  if (method === "POST" && head === "proof") {
    if (!user.caps.settings) return json({ error: "Admins only" }, 403);
    const body = await readJson(req);
    const saved = await prisma.proofRule.upsert({
      where: { callType: String(body.callType) },
      create: { callType: String(body.callType), requirePhoto: Boolean(body.requirePhoto), requireIdentity: Boolean(body.requireIdentity), requireGps: Boolean(body.requireGps), maxKm: Number(body.maxKm ?? 15) },
      update: { requirePhoto: Boolean(body.requirePhoto), requireIdentity: Boolean(body.requireIdentity), requireGps: Boolean(body.requireGps), maxKm: Number(body.maxKm ?? 15) },
    });
    return json(saved);
  }

  if (head === "report-keys" && !user.caps.security) return json({ error: "Admins only" }, 403);
  if (method === "GET" && head === "report-keys") {
    const keys = await prisma.reportKey.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
    return json({ keys });
  }
  if (method === "POST" && head === "report-keys") {
    const body = await readJson(req);
    const issued = issueReportKey();
    const row = await prisma.reportKey.create({ data: { name: String(body.name || "Report"), keyHash: issued.hash, prefix: issued.prefix } });
    return json({ key: issued.key, row });
  }
  if (method === "DELETE" && head === "report-keys") {
    const body = await readJson(req);
    await prisma.reportKey.update({ where: { id: String(body.id) }, data: { revokedAt: new Date() } });
    return json({ ok: true });
  }

  if (method === "GET" && head === "assist") return json(await dailyAiSummary());
  if (method === "POST" && head === "assist") {
    const body = await readJson(req);
    if (body.kind === "book") return json(await bookingHint(String(body.text ?? ""), body.phone ? String(body.phone) : null));
    if (body.kind === "fix") return json(await fixHints(String(body.text ?? "")));
    if (body.kind === "ask") return json(await askTickets(String(body.text ?? "")));
    if (body.kind === "summary" && body.complaintId) return json(await summariseComplaint(String(body.complaintId)));
    return json(await dailyAiSummary());
  }
  if (method === "POST" && head === "voice") {
    const body = await readJson(req);
    const lang = body.lang === "hi" ? "hi" : "en";
    const file = await storeAudio(String(body.complaintId), String(body.audio ?? ""));
    const speech = await transcribe(lang);
    const note = await prisma.voiceNote.create({
      data: { complaintId: String(body.complaintId), actorId: user.id, lang, path: file, transcript: speech.text, provider: speech.provider },
    });
    await prisma.complaintEvent.create({
      data: { complaintId: note.complaintId, actorId: user.id, actorName: user.name, type: "NOTE", message: `Voice note (${lang}): ${speech.text}` },
    });
    return json(note);
  }

  if (head === "scorecards" && method === "GET") {
    if (!user.caps.report) return json({ error: "Reports only" }, 403);
    const data = await loadScorecards(user, scope);
    const format = url.searchParams.get("format");
    if (format === "pdf") {
      const pdf = scorecardPdf(data);
      return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename=scorecards.pdf" } });
    }
    if (format === "xlsx") {
      const file = await scorecardWorkbook(data);
      return new Response(file, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=scorecards.xlsx" } });
    }
    return json(data);
  }

  if (method === "GET" && head === "search") {
    const q = url.searchParams.get("q")?.trim() ?? "";
    if (q.length < 2) return json({ complaints: [], customers: [], engineers: [] });
    const companyIds = scope === "all" ? user.companyIds : [scope];
    const companyWhere = user.role === "ADMIN" && scope === "all" ? {} : { companyId: { in: companyIds.length ? companyIds : ["__none__"] } };
    const [complaints, customers, engineers] = await Promise.all([
      listComplaints(user, scope, { q, pageSize: 8 }),
      prisma.customer.findMany({
        where: {
          mergedIntoId: null,
          ...companyWhere,
          ...(user.role === "TECHNICIAN" ? { complaints: { some: { engineerId: user.engineerId || "none" } } } : {}),
          OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }],
        },
        take: 6,
        select: { id: true, name: true, phone: true, companyId: true, district: { select: { name: true } } },
      }),
      prisma.engineer.findMany({
        where: { ...companyWhere, active: true, OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] },
        take: 6,
        select: { id: true, name: true, phone: true, companyId: true },
      }),
    ]);
    const mask = user.role === "TECHNICIAN";
    return json({
      complaints: complaints.rows,
      customers: customers.map((row) => ({ ...row, phone: displayPhone(row.phone, mask), districtName: row.district?.name ?? "" })),
      engineers,
    });
  }

  if (method === "GET" && head === "lookup") {
    const phone = normalizePhone(url.searchParams.get("phone"));
    const serial = url.searchParams.get("serial")?.trim() || null;
    const saral = url.searchParams.get("saral")?.trim() || null;
    const companyId = url.searchParams.get("companyId") || (scope !== "all" ? scope : user.companyIds[0]);
    const or = [];
    if (phone.length >= 8) or.push({ phone });
    if (serial) {
      const serialNorm = normaliseSerial(serial);
      or.push({ serialNo: serial }, { serialNorm });
    }
    if (saral) or.push({ saralId: saral }, { portalNo: saral });
    const rows = or.length
      ? await prisma.complaint.findMany({
          where: { OR: or },
          orderBy: { bookDate: "desc" },
          take: 12,
          select: { id: true, ticketNo: true, status: true, bookDate: true, closedAt: true, cancelledAt: true, companyId: true, phone: true, serialNo: true, customerId: true, customerName: true, saralId: true, natureText: true, assignedName: true },
        })
      : [];
    const customers = phone.length >= 8
      ? await prisma.customer.findMany({ where: { phone, mergedIntoId: null }, take: 4, include: { state: true, district: true, area: true, company: true } })
      : [];
    const duplicates = classifyDuplicates(rows, { phone, serialNo: serial, companyId: companyId ?? "" });
    if (saral && !duplicates.reason) {
      const saralHit = rows.find((row) => row.saralId === saral);
      if (saralHit) duplicates.reason = `Saral or portal id already used on ${saralHit.ticketNo}.`;
    }
    let history = phone.length >= 10 ? await loadCustomerHistory(phone) : null;
    const serialNormLookup = serial ? normaliseSerial(serial) : "";
    if (!history && serialNormLookup.length >= 3) {
      const serialRows = await prisma.complaint.findMany({
        where: { OR: [{ serialNorm: serialNormLookup }, { serialNo: serial }] },
        orderBy: { bookDate: "desc" },
        take: 20,
        include: { spares: true },
      });
      if (serialRows.length) {
        history = {
          customerId: serialRows[0].customerId ?? "",
          name: serialRows[0].customerName,
          phone: serialRows[0].phone,
          basis: "phone",
          assets: [],
          complaints: serialRows.map((row) => ({
            id: row.id,
            ticketNo: row.ticketNo,
            status: row.status,
            bookDate: row.bookDate,
            closedAt: row.closedAt,
            technician: row.assignedName,
            serialNo: row.serialNo,
            problem: row.actualProblem || row.natureText,
            resolution: row.actualSolution,
            spares: row.spares.map((spare) => `${spare.partName} × ${spare.qty}`),
            repeatOfTicket: row.repeatOfTicket,
            repeatWindow: row.repeatWindow,
            assetId: row.assetId,
          })),
        };
      }
    }
    const mobileHits = phone.length >= 10 ? await complaintsForMobile(prisma, phone) : [];
    const openComplaints = mobileHits
      .filter((row) => !complaintIsClosed(row.status))
      .map((row) => ({
        id: row.id,
        ticketNo: row.ticketNo,
        status: row.status,
        natureText: row.natureText,
        bookDate: row.bookDate,
        assignedName: row.assignedName,
        phone: row.phone,
      }));
    const serialNorm = serial ? normaliseSerial(serial) : "";
    const asset = serialNorm.length >= 3
      ? await prisma.asset.findFirst({
          where: { serialNorm },
          select: { productId: true, productName: true, installedAt: true, companyId: true, warrantyUntil: true, product: { select: { categoryId: true, name: true } } },
        })
      : null;
    const lastSerial = serial
      ? await prisma.complaint.findFirst({
          where: { serialNo: serial },
          orderBy: { bookDate: "desc" },
          select: { productId: true, categoryId: true, brandId: true, purchaseDate: true, productDetails: true, companyId: true },
        })
      : null;
    return json({
      customers,
      duplicates,
      openComplaints,
      history,
      asset: asset || lastSerial ? {
        productId: asset?.productId ?? lastSerial?.productId ?? null,
        categoryId: asset?.product?.categoryId ?? lastSerial?.categoryId ?? null,
        brandId: lastSerial?.brandId ?? null,
        purchaseDate: lastSerial?.purchaseDate ?? (asset?.installedAt ? asset.installedAt.toISOString().slice(0, 10) : null),
        productName: asset?.product?.name ?? asset?.productName ?? lastSerial?.productDetails ?? null,
        companyId: asset?.companyId ?? lastSerial?.companyId ?? null,
        warrantyUntil: asset?.warrantyUntil ? asset.warrantyUntil.toISOString() : null,
      } : null,
    });
  }

  if (method === "POST" && head === "customers" && id === "merge") {
    if (user.role !== "ADMIN") return json({ error: "Only an admin can merge customers" }, 403);
    const body = await readJson(req);
    let dropId = String(body.dropId ?? "");
    if (!dropId && body.phone) {
      const found = await findCustomer(prisma, { phone: String(body.phone), name: String(body.name ?? "") });
      dropId = found?.customer.id ?? "";
    }
    return json(await mergeCustomers(user, String(body.keepId ?? ""), dropId));
  }

  if (method === "POST" && head === "assets" && id) {
    if (user.role !== "ADMIN" && !user.caps.masterWrite) return json({ error: "You cannot update this asset" }, 403);
    const body = await readJson(req);
    const warrantyUntil = body.warrantyUntil ? new Date(String(body.warrantyUntil)) : null;
    const amcUntil = body.amcUntil ? new Date(String(body.amcUntil)) : null;
    const asset = await prisma.asset.update({
      where: { id },
      data: {
        warrantyUntil: body.warrantyUntil === "" ? null : warrantyUntil,
        amcUntil: body.amcUntil === "" ? null : amcUntil,
      },
    });
    return json({ id: asset.id });
  }

  if (method === "GET" && head === "suggest") {
    const product = url.searchParams.get("productId") ? await prisma.product.findUnique({ where: { id: url.searchParams.get("productId")! } }) : null;
    const ranked = await suggestTechnicians({
      companyId: url.searchParams.get("companyId") || (scope !== "all" ? scope : ""),
      pincode: url.searchParams.get("pincode"),
      districtId: url.searchParams.get("districtId"),
      stateId: url.searchParams.get("stateId"),
      productType: product?.type,
      callType: url.searchParams.get("callType"),
    });
    return json({ suggestions: ranked });
  }

  if (method === "GET" && head === "options") {
    const companyIds = user.role === "ADMIN" && scope === "all" ? undefined : scope === "all" ? user.companyIds : [scope];
    const companyFilter = companyIds ? { companyId: { in: companyIds } } : {};
    const [companies, states, districts, areas, pincodes, categories, products, engineers, brands, issues, problems, solutions, checks, holds] = await Promise.all([
      prisma.company.findMany({ where: user.role === "ADMIN" ? {} : { id: { in: user.companyIds } }, orderBy: { code: "asc" } }),
      prisma.state.findMany({ orderBy: { name: "asc" } }),
      prisma.district.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, stateId: true } }),
      Promise.resolve([] as { id: string; name: string; districtId: string }[]),
      Promise.resolve([] as { code: string; districtId: string; areaId: string | null }[]),
      prisma.category.findMany({ orderBy: { name: "asc" } }),
      prisma.product.findMany({ where: { active: true, ...companyFilter }, orderBy: { name: "asc" } }),
      prisma.engineer.findMany({ where: { active: true, ...companyFilter }, orderBy: { name: "asc" } }),
      prisma.brand.findMany({ where: companyFilter, orderBy: { name: "asc" } }),
      prisma.complaintIssue.findMany({ orderBy: { name: "asc" } }),
      prisma.actualProblem.findMany({ orderBy: { name: "asc" } }),
      prisma.actualSolution.findMany({ orderBy: { name: "asc" } }),
      prisma.checkItem.findMany({ orderBy: { sort: "asc" } }),
      prisma.holdStatus.findMany({ orderBy: { name: "asc" } }),
    ]);
    return json({ companies, states, districts, areas, pincodes, categories, products, engineers, brands, issues, problems, solutions, checks, holds });
  }

  if (method === "GET" && head === "views") {
    const views = await prisma.savedView.findMany({ where: { userId: user.id, entity: "complaints" }, orderBy: { name: "asc" } });
    return json({ views });
  }
  if (method === "POST" && head === "views") {
    const body = await readJson(req);
    const view = await prisma.savedView.upsert({
      where: { userId_entity_name: { userId: user.id, entity: "complaints", name: String(body.name).slice(0, 60) } },
      create: { userId: user.id, entity: "complaints", name: String(body.name).slice(0, 60), filters: JSON.stringify(body.filters ?? {}) },
      update: { filters: JSON.stringify(body.filters ?? {}) },
    });
    return json({ view });
  }
  if (method === "DELETE" && head === "views" && id) {
    await prisma.savedView.deleteMany({ where: { id, userId: user.id } });
    return json({ ok: true });
  }

  if (head === "complaints" && method === "GET" && !id) {
    return json(await listComplaints(user, scope, { ...filtersFromRecord(Object.fromEntries(url.searchParams.entries())), cursor: url.searchParams.get("cursor") ?? undefined }));
  }
  if (head === "customers" && method === "GET" && !id) {
    const cursor = url.searchParams.get("cursor");
    const rows = await prisma.customer.findMany({
      where: {
        mergedIntoId: null,
        ...(cursor ? { id: { gt: cursor } } : {}),
        ...(scope === "all" || user.role === "ADMIN" ? {} : { companyId: scope === "all" ? undefined : scope }),
        ...(user.role === "TECHNICIAN" ? { complaints: { some: { engineerId: user.engineerId || "none" } } } : {}),
      },
      orderBy: { id: "asc" },
      take: 50,
      select: { id: true, name: true, phone: true },
    });
    return json({ rows, nextCursor: rows.length === 50 ? rows[rows.length - 1].id : null });
  }
  if (head === "complaints" && method === "POST" && !id) return json(await createComplaint(user, await readJson(req)), 201);
  if (head === "complaints" && method === "POST" && id === "bulk") return json(await bulkUpdate(user, scope, await readJson(req)));
  if (head === "complaints" && id && method === "PATCH") return json(await updateComplaint(user, scope, id, await readJson(req)));
  if (head === "complaints" && id && method === "GET") {
    const row = await getComplaint(user, scope, id);
    return row ? json(row) : json({ error: "Not found" }, 404);
  }

  if (method === "POST" && head === "reference") {
    if (!user.caps.masterWrite) return json({ error: "Admins only" }, 403);
    const { loadReference } = await import("@/server/load-reference.mjs");
    return json(await loadReference(prisma));
  }
  if (method === "POST" && head === "pincodes-csv") {
    if (!user.caps.masterWrite) return json({ error: "Admins only" }, 403);
    const body = await readJson(req);
    const { parsePincodeCsv } = await import("@/data/reference.mjs");
    const { importPincodes } = await import("@/server/load-reference.mjs");
    return json(await importPincodes(prisma, parsePincodeCsv(String(body.csv ?? ""))));
  }

  if (head === "masters" && id) {
    const def = masterDef(id);
    if (!def) return json({ error: "Unknown master" }, 404);
    if (!user.caps.masterView && !user.caps.masterWrite) return json({ error: "No access" }, 403);
    if (method === "GET") {
      const page = Number(url.searchParams.get("page") ?? 1);
      const [list, options] = await Promise.all([
        listMaster(def, url.searchParams.get("q") ?? undefined, page, scope, url.searchParams.get("cursor"), user),
        masterOptions(),
      ]);
      return json({ ...list, options, canWrite: user.caps.masterWrite });
    }
    if (method === "POST") return json(await saveMaster(user, def, await readJson(req)));
    if (method === "PATCH") {
      const body = await readJson(req);
      return json(await saveMaster(user, def, body, String(body.id)));
    }
    if (method === "DELETE") return json(await deleteMaster(user, def, url.searchParams.get("id") || ""));
  }

  if (head === "import" && method === "GET" && id === "stats") {
    if (!viaImportToken) return json({ error: "Import token required" }, 401);
    const { importStats } = await import("@/server/import-stats");
    return json(await importStats(user));
  }
  if (head === "import" && method === "POST" && !viaImportToken && !user.caps.security) return json({ error: "Admins only" }, 403);
  if (head === "import" && method === "POST" && id === "preview") {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Choose a file" }, 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    return json(await previewImport(file.name, bytes));
  }
  if (head === "import" && method === "POST" && id === "commit") {
    const body = await readJson(req);
    if (body.entity === "closed-dates") {
      const { importClosedDates } = await import("@/server/importer");
      const rows = Array.isArray(body.rows) ? body.rows : [];
      return json(await importClosedDates(rows));
    }
    if (body.entity === "pincode-blocks") {
      if (!viaImportToken) return json({ error: "Import token required" }, 401);
      const { linkPincodeBlocks } = await import("@/server/pincode-blocks");
      return json(await linkPincodeBlocks(Array.isArray(body.rows) ? body.rows : []));
    }
    return json(await commitImport(user, body));
  }

  if (head === "report-export" && method === "GET") {
    if (!user.caps.security && !user.caps.report) return json({ error: "You cannot export reports" }, 403);
    const { runReport } = await import("@/server/reports");
    const report = await runReport(url.searchParams.get("slug") ?? "", user, scope, filtersFromRecord(Object.fromEntries(url.searchParams.entries())));
    if (!report) return json({ error: "Unknown report" }, 404);
    if (url.searchParams.get("format") === "pdf") {
      const { textPdf } = await import("@/lib/pdf");
      const lines = [report.title, ...report.rows.slice(0, 40).map((row) => report.columns.map((column) => `${column.label}: ${String((row as Record<string, unknown>)[column.key] ?? "")}`).join(" · "))];
      return new Response(textPdf(report.title, lines), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${report.slug}.pdf"` } });
    }
    const header = report.columns.map((column) => column.label).join(",");
    const lines = report.rows.map((row) => report.columns.map((column) => {
      const value = String((row as Record<string, unknown>)[column.key] ?? "");
      return `"${value.replace(/"/g, '""')}"`;
    }).join(","));
    return new Response([header, ...lines].join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="${report.slug}.csv"` } });
  }
  if (head === "exports" && method === "GET") {
    if (!user.caps.export && !user.caps.security) return json({ error: "You cannot export" }, 403);
    const jobs = await prisma.exportJob.findMany({ where: user.caps.security ? {} : { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20 });
    return json({ jobs });
  }
  if (head === "exports" && method === "POST") {
    if (!user.caps.export) return json({ error: "You cannot export" }, 403);
    const body = await readJson(req);
    const job = await enqueueExport(user, scope, filtersFromRecord(body.filters ?? {}), body.format === "xlsx" ? "xlsx" : "csv");
    return json({ job });
  }
  if (head === "exports" && id && extra === "file" && method === "GET") {
    const job = await prisma.exportJob.findUnique({ where: { id } });
    if (!job || !job.filePath || job.status !== "DONE") return json({ error: "Not ready" }, 404);
    if (job.userId !== user.id && !user.caps.security) return json({ error: "Not your export" }, 403);
    const excel = (job.fileName ?? "").endsWith(".xlsx");
    const contentType = excel ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv";
    const signed = await signedObjectUrl(job.filePath, { filename: job.fileName ?? "export.csv", contentType });
    if (signed) return Response.redirect(signed, 302);
    const bytes = await loadObject(job.filePath);
    return new Response(bytes, { headers: { "Content-Type": contentType, "Content-Disposition": `attachment; filename="${job.fileName ?? "export.csv"}"` } });
  }

  if (head === "attachments" && method === "POST") {
    const form = await req.formData();
    const file = form.get("file");
    const complaintId = String(form.get("complaintId") ?? "");
    if (!(file instanceof File)) return json({ error: "Choose a file" }, 400);
    if (file.size > 5_000_000) return json({ error: "Files must be under 5 MB" }, 400);
    const complaint = await getComplaint(user, scope, complaintId);
    if (!complaint) return json({ error: "Complaint not found" }, 404);
    const stored = `uploads/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "")}`;
    await saveObject(stored, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream");
    const attachment = await prisma.attachment.create({
      data: { complaintId: complaint.id, fileName: file.name, mime: file.type, size: file.size, path: stored, uploadedBy: user.id },
    });
    await prisma.complaintEvent.create({ data: { complaintId: complaint.id, actorId: user.id, actorName: user.name, type: "ATTACHMENT", message: `Attached ${file.name}` } });
    return json({ attachment });
  }
  if (head === "attachments" && id && method === "GET") {
    const attachment = await prisma.attachment.findUnique({ where: { id }, include: { complaint: true } });
    if (!attachment) return json({ error: "Not found" }, 404);
    const { canSee } = await import("@/server/scope");
    if (!canSee(user, scope, attachment.complaint, { anyAssignedCompany: true })) return json({ error: "Not found" }, 404);
    const key = attachment.path.includes("/") ? attachment.path : `uploads/${attachment.path}`;
    const signed = await signedObjectUrl(key, { filename: attachment.fileName, contentType: attachment.mime || "application/octet-stream" });
    if (signed) return Response.redirect(signed, 302);
    const bytes = await loadObject(key);
    return new Response(bytes, {
      headers: {
        "Content-Type": attachment.mime || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${attachment.fileName.replace(/"/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (head === "media" && method === "POST") {
    if (!user.caps.note && !user.caps.close && !user.caps.book) return json({ error: "You cannot add photos" }, 403);
    const form = await req.formData();
    const file = form.get("file");
    const slot = String(form.get("slot") ?? "");
    const complaintId = String(form.get("complaintId") ?? "");
    const proofSlot = slot === "SITE_VIDEO" || slot === "JCR";
    if (!isImageSlot(slot) && !proofSlot) return json({ error: "Choose a photo slot" }, 400);
    if (!(file instanceof File)) return json({ error: "Choose a file" }, 400);
    const limit = slot === "SITE_VIDEO" ? 20_000_000 : 5_000_000;
    if (file.size > limit) return json({ error: slot === "SITE_VIDEO" ? "Video must be under 20 MB" : "Files must be under 5 MB" }, 400);
    const complaint = await getComplaint(user, scope, complaintId);
    if (!complaint) return json({ error: "Complaint not found" }, 404);
    const taken = await prisma.fieldMedia.findFirst({ where: { complaintId: complaint.id, kind: slot } });
    if (taken) return json({ error: "That slot already has a photo" }, 409);
    const stored = `uploads/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "")}`;
    await saveObject(stored, Buffer.from(await file.arrayBuffer()), file.type || "image/jpeg");
    const note = String(form.get("note") ?? "").slice(0, 240) || file.name;
    const media = await prisma.fieldMedia.create({ data: { complaintId: complaint.id, kind: slot, path: stored, note } });
    await prisma.auditLog.create({
      data: { userId: user.id, companyId: complaint.companyId, entity: "Complaint", entityId: complaint.id, action: "MEDIA", summary: `${complaint.ticketNo}: uploaded ${slot}` },
    });
    return json({ media });
  }
  if (head === "media" && id && method === "GET") {
    const media = await prisma.fieldMedia.findUnique({ where: { id }, include: { complaint: true } });
    if (!media) return json({ error: "Not found" }, 404);
    const { canSee } = await import("@/server/scope");
    if (!canSee(user, scope, media.complaint, { anyAssignedCompany: true })) return json({ error: "Not found" }, 404);
    const bytes = await loadObject(media.path);
    const download = url.searchParams.get("download") === "1";
    const name = (media.note || `${media.kind}.jpg`).replace(/"/g, "");
    const lower = name.toLowerCase();
    const mime = lower.endsWith(".mp4") ? "video/mp4" : lower.endsWith(".webm") ? "video/webm" : lower.endsWith(".pdf") ? "application/pdf" : "image/jpeg";
    return new Response(bytes, {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  if (head === "media-pack" && id && method === "GET") {
    const complaint = await getComplaint(user, scope, id);
    if (!complaint) return json({ error: "Complaint not found" }, 404);
    const media = await prisma.fieldMedia.findMany({ where: { complaintId: complaint.id } });
    const files = [];
    for (const item of media) {
      try {
        files.push({ name: `${item.kind}-${item.note || item.id}`, data: await loadObject(item.path) });
      } catch { /* skip a missing file */ }
    }
    if (!files.length) return json({ error: "No photos yet" }, 404);
    const zip = storeZip(files);
    return new Response(zip, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${complaint.ticketNo}-photos.zip"` } });
  }

  if (head === "settings" && method === "GET") {
    if (!user.caps.settings) return json({ error: "Admins only" }, 403);
    const [slas, rules, templates, webhooks, escalations, summary] = await Promise.all([
      prisma.slaPolicy.findMany({ include: { company: true }, orderBy: [{ companyId: "asc" }, { callType: "asc" }] }),
      prisma.rule.findMany({ orderBy: { name: "asc" } }),
      prisma.notificationTemplate.findMany({ orderBy: [{ event: "asc" }, { channel: "asc" }] }),
      prisma.webhookEndpoint.findMany({ orderBy: { url: "asc" } }),
      prisma.escalationLog.findMany({ orderBy: { at: "desc" }, take: 20 }),
      prisma.appSetting.findUnique({ where: { key: "lastSummary" } }),
    ]);
    let parsedSummary = null;
    if (summary?.value) {
      try { parsedSummary = JSON.parse(summary.value); } catch { parsedSummary = null; }
    }
    return json({ slas, rules, templates, webhooks, escalations, summary: parsedSummary });
  }
  if (head === "settings" && method === "POST") {
    if (!user.caps.settings) return json({ error: "Admins only" }, 403);
    const body = await readJson(req);
    if (body.kind === "sla") {
      await prisma.slaPolicy.upsert({
        where: { companyId_callType: { companyId: body.companyId, callType: body.callType } },
        create: { companyId: body.companyId, callType: body.callType, hours: Number(body.hours) },
        update: { hours: Number(body.hours) },
      });
    } else if (body.kind === "rule") {
      await prisma.rule.create({ data: { name: body.name, companyId: body.companyId || null, definition: JSON.stringify(body.definition), active: true } });
    } else if (body.kind === "rule-delete") {
      await prisma.rule.delete({ where: { id: body.id } });
    } else if (body.kind === "template") {
      await prisma.notificationTemplate.update({ where: { id: body.id }, data: { body: body.body, active: Boolean(body.active) } });
    } else if (body.kind === "webhook") {
      await prisma.webhookEndpoint.create({ data: { url: body.url, secret: body.secret || null, events: body.events || "complaint.created,complaint.closed", companyId: body.companyId || null, active: true } });
    } else if (body.kind === "escalate") {
      return json(await runEscalation({ force: true, maxBatches: 10 }));
    } else if (body.kind === "summary") {
      return json(await runSummary());
    } else if (body.kind === "wa-template") {
      await prisma.notificationTemplate.upsert({
        where: { companyId_event_channel: { companyId: body.companyId, event: body.event, channel: "WHATSAPP" } },
        create: { companyId: body.companyId, event: body.event, channel: "WHATSAPP", body: body.body, active: true },
        update: { body: body.body, active: body.active !== false },
      });
    }
    return json({ ok: true });
  }

  if (head === "users" && method === "POST") {
    if (!user.caps.security) return json({ error: "Admins only" }, 403);
    const body = await readJson(req);
    const password = String(body.password ?? "").trim();
    if (!password) return json({ error: "Enter a password" }, 400);
    const problem = passwordProblem(password, body.name, body.phone, body.email);
    if (problem) return json({ error: problem }, 400);
    const bcrypt = await import("bcryptjs");
    const created = await prisma.user.create({
      data: {
        name: body.name,
        email: String(body.email).toLowerCase(),
        passwordHash: await bcrypt.hash(password, 10),
        role: body.role,
        mustChangePassword: false,
        phone: body.phone || null,
        memberships: { create: (body.companyIds ?? []).map((companyId: string) => ({ companyId })) },
        states: { create: (body.stateIds ?? []).map((stateId: string) => ({ stateId })) },
        districts: { create: (body.districtIds ?? []).map((districtId: string) => ({ districtId })) },
        brands: { create: (body.brandIds ?? []).map((brandId: string) => ({ brandId })) },
      },
    });
    return json({ id: created.id });
  }
  if (head === "users" && method === "PATCH" && id) {
    if (!user.caps.security) return json({ error: "Admins only" }, 403);
    const body = await readJson(req);
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { name: body.name, role: body.role, active: body.active !== false, phone: body.phone || null } }),
      prisma.userCompany.deleteMany({ where: { userId: id } }),
      prisma.userState.deleteMany({ where: { userId: id } }),
      prisma.userDistrict.deleteMany({ where: { userId: id } }),
      prisma.userBrand.deleteMany({ where: { userId: id } }),
      prisma.userCompany.createMany({ data: (body.companyIds ?? []).map((companyId: string) => ({ userId: id, companyId })) }),
      prisma.userState.createMany({ data: (body.stateIds ?? []).map((stateId: string) => ({ userId: id, stateId })) }),
      prisma.userDistrict.createMany({ data: (body.districtIds ?? []).map((districtId: string) => ({ userId: id, districtId })) }),
      prisma.userBrand.createMany({ data: (body.brandIds ?? []).map((brandId: string) => ({ userId: id, brandId })) }),
    ]);
    return json({ ok: true });
  }

  return json({ error: "Not found" }, 404);
}
