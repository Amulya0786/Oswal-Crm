export const HAPPY_ATTEMPTS_LIMIT = 3;

export type HappyAnswers = {
  pumpRunning: boolean;
  technicianVisited: boolean;
  extraMoney: boolean;
  satisfaction: "HAPPY" | "AVERAGE" | "UNHAPPY";
  remark?: string;
};

export function happyRedFlags(answers: Pick<HappyAnswers, "pumpRunning" | "technicianVisited" | "extraMoney">) {
  const reasons: string[] = [];
  if (!answers.pumpRunning) reasons.push("Pump not running");
  if (!answers.technicianVisited) reasons.push("Never Visited");
  if (answers.extraMoney) reasons.push("Money Demanded");
  return reasons;
}

export function nextHappyAttempt(current: number) {
  const attempts = current + 1;
  return {
    attempts,
    unreachable: attempts >= HAPPY_ATTEMPTS_LIMIT,
    status: attempts >= HAPPY_ATTEMPTS_LIMIT ? "UNREACHABLE" : "PENDING",
  };
}

export function satisfactionRating(satisfaction: HappyAnswers["satisfaction"]) {
  if (satisfaction === "HAPPY") return 5;
  if (satisfaction === "AVERAGE") return 3;
  return 1;
}

export function isGovtPortal(portal: string | null | undefined) {
  return Boolean(portal && ["MSEDCL", "HAREDA", "MEDA", "PM_KUSUM"].includes(portal));
}
