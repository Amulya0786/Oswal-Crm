import { ageDays } from "@/lib/time";
import { isPortalTicket } from "@/lib/portal";

export type PortalRule = {
  portal: string;
  stateName: string;
  slaDays: number;
  graceDays: number;
  approachDays: number;
  penaltyPerDay: number;
};

export const DEFAULT_PORTAL_RULES: PortalRule[] = [
  { portal: "MSEDCL", stateName: "", slaDays: 7, graceDays: 2, approachDays: 2, penaltyPerDay: 100 },
  { portal: "HAREDA", stateName: "", slaDays: 7, graceDays: 2, approachDays: 2, penaltyPerDay: 100 },
  { portal: "MEDA", stateName: "", slaDays: 7, graceDays: 2, approachDays: 2, penaltyPerDay: 100 },
  { portal: "PM_KUSUM", stateName: "Rajasthan", slaDays: 7, graceDays: 2, approachDays: 2, penaltyPerDay: 100 },
];

const OPEN = new Set(["OPEN", "ASSIGNED", "REASSIGNED", "PENDING", "PENDING_CLOSURE"]);

export function ruleFor(rules: PortalRule[], portal: string | null | undefined, stateName: string | null | undefined) {
  if (!portal) return null;
  const state = (stateName ?? "").trim().toLowerCase();
  return rules.find((rule) => rule.portal === portal && rule.stateName.trim().toLowerCase() === state)
    ?? rules.find((rule) => rule.portal === portal && rule.stateName.trim() === "")
    ?? DEFAULT_PORTAL_RULES.find((rule) => rule.portal === portal && (!rule.stateName || rule.stateName.toLowerCase() === state))
    ?? null;
}

export type PenaltyView = {
  open: boolean;
  ageDays: number;
  slaDays: number;
  remainingDays: number;
  penaltyDays: number;
  penaltyRupees: number;
  approaching: boolean;
  overdue: boolean;
  penaltyRunning: boolean;
  badges: string[];
};

export function assessPortalPenalty(input: {
  portal: string | null | undefined;
  stateName: string | null | undefined;
  status: string;
  bookDate: Date;
  now?: Date;
  rules: PortalRule[];
}): PenaltyView | null {
  if (!isPortalTicket(input.portal) || !OPEN.has(input.status)) return null;
  const rule = ruleFor(input.rules, input.portal, input.stateName);
  if (!rule) return null;
  const now = input.now ?? new Date();
  const age = ageDays(input.bookDate, now);
  const remainingDays = rule.slaDays - age;
  const penaltyDays = Math.max(0, age - rule.graceDays);
  const penaltyRupees = penaltyDays * rule.penaltyPerDay;
  const overdue = age > rule.slaDays;
  const approaching = !overdue && remainingDays <= rule.approachDays;
  const penaltyRunning = penaltyRupees > 0;
  const badges: string[] = [];
  if (approaching) badges.push(`Approaching SLA · ${remainingDays}d left`);
  if (overdue) badges.push("Overdue");
  if (penaltyRunning) badges.push(`Penalty Running ₹${penaltyRupees}`);
  return { open: true, ageDays: age, slaDays: rule.slaDays, remainingDays, penaltyDays, penaltyRupees, approaching, overdue, penaltyRunning, badges };
}
