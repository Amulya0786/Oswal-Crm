import { getScope } from "@/server/auth";
import { json } from "@/server/http";
import { ensurePlace, lookupPincode, pincodeStatus, reversePincodes } from "@/server/pincode";

export async function GET(req: Request) {
  const { user } = await getScope();
  if (!user) return json({ error: "Sign in required" }, 401);
  const url = new URL(req.url);
  const code = (url.searchParams.get("code") ?? "").trim();
  const state = (url.searchParams.get("state") ?? "").trim();
  const district = (url.searchParams.get("district") ?? "").trim();
  if (url.searchParams.get("status") === "1") return json(pincodeStatus());
  if (code) {
    const hit = await lookupPincode(code);
    if (!hit) return json({ error: "Pincode not found" }, 404);
    const place = await ensurePlace(hit);
    return json({ ...hit, ...place });
  }
  if (state || district) return json({ rows: await reversePincodes(state, district) });
  return json(pincodeStatus());
}
