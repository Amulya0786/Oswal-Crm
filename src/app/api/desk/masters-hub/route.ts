import { getScope } from "@/server/auth";
import { fail, json, readJson } from "@/server/http";
import { findCustomerDuplicates, listCustomersMaster, listIssuesMaster, listPortalRules, listProductsMaster, mergeCustomerPair, saveIssueMaster, savePortalRule, saveProductMaster } from "@/server/masters-hub";
import { prisma } from "@/server/db";

export async function GET(req: Request) {
  try {
    const { user } = await getScope();
    if (!user?.caps.masterView && !user?.caps.masterWrite) return json({ error: "No access" }, 403);
    const url = new URL(req.url);
    const kind = url.searchParams.get("kind") ?? "";
    if (kind === "customers") return json({ rows: await listCustomersMaster(url.searchParams.get("q") ?? undefined, user ?? undefined), duplicates: user?.role === "ADMIN" ? await findCustomerDuplicates() : { mobiles: [], serials: [] }, canWrite: Boolean(user?.caps.masterWrite) });
    if (kind === "issues") return json({ ...(await listIssuesMaster()), canWrite: Boolean(user?.caps.masterWrite) });
    if (kind === "portals") return json({ rows: await listPortalRules(), canWrite: Boolean(user?.caps.masterWrite) });
    if (kind === "products") return json({ rows: await listProductsMaster(), categories: await prisma.category.findMany({ orderBy: { name: "asc" } }), brands: await prisma.brand.findMany({ orderBy: { name: "asc" } }), canWrite: Boolean(user?.caps.masterWrite) });
    return json({ error: "Unknown master" }, 404);
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user } = await getScope();
    if (!user) return json({ error: "Sign in required" }, 401);
    const body = await readJson(req);
    if (body.kind === "merge") return json(await mergeCustomerPair(user, String(body.keepId ?? ""), String(body.dropId ?? "")));
    if (body.kind === "issue") return json(await saveIssueMaster(user, body, body.id ? String(body.id) : undefined));
    if (body.kind === "portal") return json(await savePortalRule(user, body, body.id ? String(body.id) : undefined));
    if (body.kind === "product") return json(await saveProductMaster(user, body, body.id ? String(body.id) : undefined));
    if (body.kind === "deactivate-product") {
      if (!user.caps.masterWrite) return json({ error: "Admins only" }, 403);
      return json(await prisma.product.update({ where: { id: String(body.id) }, data: { active: false, updatedBy: user.name } }));
    }
    if (body.kind === "deactivate-issue") {
      if (!user.caps.masterWrite) return json({ error: "Admins only" }, 403);
      return json(await prisma.complaintIssue.update({ where: { id: String(body.id) }, data: { active: false, updatedBy: user.name } }));
    }
    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    return fail(error);
  }
}
