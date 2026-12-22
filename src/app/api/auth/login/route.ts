import { NextResponse } from "next/server";
import { cookieFlags } from "@/lib/cookies";
import { issueTotpSetup, login } from "@/server/auth";
import { defaultCompanyScope } from "@/lib/company-scope";
import { clientIp, fail } from "@/server/http";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const result = await login(String(body.email ?? ""), String(body.password ?? ""), {
      ip: clientIp(req) ?? undefined,
      userAgent: req.headers.get("user-agent") ?? undefined,
      totp: body.totp ? String(body.totp) : undefined,
    });
    if (!result) return NextResponse.json({ error: "Email or password is wrong" }, { status: 401 });
    if ("locked" in result) return NextResponse.json({ error: "This account is locked for 15 minutes" }, { status: 423 });
    if ("needsTotp" in result) return NextResponse.json({ needsTotp: true }, { status: 401 });
    if ("setupTotp" in result) {
      const setup = await issueTotpSetup(result.userId);
      const response = NextResponse.json({ setupTotp: true }, { status: 403 });
      response.cookies.set("oswal_totp_setup", setup, cookieFlags(true, 60 * 10));
      return response;
    }
    const response = NextResponse.json({ ok: true, name: result.user.name, role: result.user.role, mustChangePassword: result.user.mustChangePassword });
    const remember = body.remember === true;
    response.cookies.set("oswal_session", result.token, remember ? cookieFlags(true, 60 * 60 * 24 * 30) : cookieFlags(true));
    response.cookies.set("oswal_company", defaultCompanyScope(result.user), cookieFlags(false, 60 * 60 * 24 * 30));
    return response;
  } catch (error) {
    return fail(error);
  }
}
