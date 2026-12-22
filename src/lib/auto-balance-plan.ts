export type BalanceTicket = { id: string; ticketNo: string; districtId: string | null; districtName: string | null; stateId: string | null };
export type BalanceEngineer = { id: string; name: string; districtId: string | null; stateId: string | null; coveredDistrictIds: string[]; openCount: number };

export type BalancePlanRow = {
  ticketNo: string;
  engineerId: string;
  engineer: string;
  district: string;
  openCount: number;
  adding: number;
};

export function planDistrictBalance(tickets: BalanceTicket[], engineers: BalanceEngineer[]) {
  const load = new Map(engineers.map((engineer) => [engineer.id, engineer.openCount]));
  const adding = new Map<string, number>();
  const plan: BalancePlanRow[] = [];
  for (const ticket of tickets) {
    const pool = engineers.filter((engineer) => {
      if (ticket.stateId && engineer.stateId !== ticket.stateId) return false;
      if (!ticket.districtId) return true;
      return engineer.districtId === ticket.districtId || engineer.coveredDistrictIds.includes(ticket.districtId);
    });
    const choices = (pool.length ? pool : engineers.filter((engineer) => !ticket.stateId || engineer.stateId === ticket.stateId))
      .slice()
      .sort((left, right) => (load.get(left.id) ?? 0) - (load.get(right.id) ?? 0) || left.name.localeCompare(right.name));
    const chosen = choices[0];
    if (!chosen) {
      plan.push({ ticketNo: ticket.ticketNo, engineerId: "", engineer: "No engineer available", district: ticket.districtName ?? "Any", openCount: 0, adding: 0 });
      continue;
    }
    const current = chosen.openCount;
    const nextAdd = (adding.get(chosen.id) ?? 0) + 1;
    adding.set(chosen.id, nextAdd);
    load.set(chosen.id, (load.get(chosen.id) ?? 0) + 1);
    plan.push({
      ticketNo: ticket.ticketNo,
      engineerId: chosen.id,
      engineer: chosen.name,
      district: ticket.districtName ?? "Any",
      openCount: current,
      adding: nextAdd,
    });
  }
  return plan;
}

export function groupBalancePlan(plan: BalancePlanRow[]) {
  const groups = new Map<string, { district: string; engineer: string; openCount: number; tickets: string[] }>();
  for (const row of plan) {
    const key = `${row.district}::${row.engineerId || row.engineer}`;
    const current = groups.get(key) ?? { district: row.district, engineer: row.engineer, openCount: row.openCount, tickets: [] };
    current.tickets.push(row.ticketNo);
    groups.set(key, current);
  }
  return [...groups.values()];
}
