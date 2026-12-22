import { getScope } from "@/server/auth";
import { fail, json, readJson } from "@/server/http";
import { loadHappyQueue, raiseHappyAlert, recordHappyAttempt, reopenFromHappy, saveHappyVerification } from "@/server/happy-calling";
import type { HappyAnswers } from "@/lib/happy-calling";

export async function GET() {
  try {
    const { user, scope } = await getScope();
    if (!user) return json({ error: "Sign in required" }, 401);
    return json(await loadHappyQueue(user, scope));
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, scope } = await getScope();
    if (!user) return json({ error: "Sign in required" }, 401);
    const body = await readJson(req);
    const id = String(body.id ?? "");
    if (body.action === "attempt") return json(await recordHappyAttempt(user, scope, id, String(body.reason ?? "NO_ANSWER")));
    if (body.action === "verify") {
      const answers: HappyAnswers = {
        pumpRunning: Boolean(body.pumpRunning),
        technicianVisited: Boolean(body.technicianVisited),
        extraMoney: Boolean(body.extraMoney),
        satisfaction: body.satisfaction === "AVERAGE" || body.satisfaction === "UNHAPPY" ? body.satisfaction : "HAPPY",
        remark: body.remark ? String(body.remark) : "",
      };
      return json(await saveHappyVerification(user, scope, id, answers));
    }
    if (body.action === "reopen") return json(await reopenFromHappy(user, scope, id, String(body.reason ?? "Happy Calling red flag")));
    if (body.action === "alert") return json(await raiseHappyAlert(user, scope, id, String(body.reason ?? "Happy Calling red flag")));
    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    return fail(error);
  }
}
