import { getScope } from "@/server/auth";
import { json, readJson, fail } from "@/server/http";
import { commitRosterImport, createStaffLogin, deactivateRoster, listRoster, previewRosterImport, rosterTemplate, saveRoster } from "@/server/roster";

export async function GET(req: Request) {
  try {
    const { user } = await getScope();
    if (!user?.caps.masterView && !user?.caps.masterWrite) return json({ error: "No access" }, 403);
    const url = new URL(req.url);
    if (url.searchParams.get("template") === "1") {
      const bytes = await rosterTemplate();
      return new Response(bytes, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=field-staff-12-column.xlsx" } });
    }
    return json({ rows: await listRoster(url.searchParams.get("kind") ?? undefined, user), canWrite: Boolean(user.caps.masterWrite) });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user } = await getScope();
    if (!user) return json({ error: "Sign in required" }, 401);
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return json({ error: "Choose the 12-column roster file" }, 400);
      return json(await previewRosterImport(Buffer.from(await file.arrayBuffer())));
    }
    const body = await readJson(req);
    if (body.action === "commit") return json(await commitRosterImport(user, body.rows ?? []));
    if (body.action === "login") return json(await createStaffLogin(user, String(body.id ?? "")));
    if (body.action === "deactivate") return json(await deactivateRoster(user, String(body.id ?? "")));
    return json(await saveRoster(user, body, body.id ? String(body.id) : undefined));
  } catch (error) {
    return fail(error);
  }
}
