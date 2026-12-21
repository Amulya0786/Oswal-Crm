import { getScope } from "@/server/auth";
import { json } from "@/server/http";
import { prisma } from "@/server/db";
import { normalizePhone } from "@/lib/mask";

export async function GET(req: Request) {
  const { user } = await getScope();
  if (!user) return json({ error: "Sign in required" }, 401);
  const phone = normalizePhone(new URL(req.url).searchParams.get("phone") ?? "");
  if (!phone) return json({ error: "Phone required" }, 400);
  const complaint = await prisma.complaint.findFirst({
    where: { phone },
    orderBy: { bookDate: "desc" },
    select: { ticketNo: true, customerName: true, status: true, stateName: true, districtName: true },
  });
  return json({ phone, complaint });
}
