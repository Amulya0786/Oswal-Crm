import { NextResponse } from "next/server";
import { cookieFlags } from "@/lib/cookies";
import { getCurrentUser } from "@/server/auth";
import { companySelectionAllowed } from "@/lib/company-scope";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const body = await req.json();
  const companyId = String(body.companyId ?? "");
  if (!companySelectionAllowed(user, companyId)) {
    return NextResponse.json({ error: companyId === "all" ? "All Companies is only available when you belong to more than one company" : "You do not have that company" }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set("oswal_company", companyId, cookieFlags(false, 60 * 60 * 24 * 30));
  return response;
}
