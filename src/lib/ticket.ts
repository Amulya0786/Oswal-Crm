import { yyMMdd } from "./time";

/** New tickets are OPL-YYMMDD-001. Older tickets stay OPLYYMMDD001. Both forms parse. */
export function formatTicketNo(date: Date, seq: number) {
  const key = yyMMdd(date);
  const width = seq > 999 ? String(seq).length : 3;
  return `OPL-${key}-${String(seq).padStart(width, "0")}`;
}

export function compactTicketNo(ticket: string) {
  return ticket.trim().toUpperCase().replace(/-/g, "");
}

export function parseTicketNo(ticket: string): { dateKey: string; seq: number } | null {
  const match = /^OPL(\d{6})(\d{3,})$/.exec(compactTicketNo(ticket));
  if (!match) return null;
  return { dateKey: match[1], seq: Number(match[2]) };
}

export function ticketAliases(ticket: string) {
  const compact = compactTicketNo(ticket);
  const parsed = parseTicketNo(compact);
  if (!parsed) return [ticket];
  const width = parsed.seq > 999 ? String(parsed.seq).length : 3;
  const seq = String(parsed.seq).padStart(width, "0");
  return [...new Set([ticket, compact, `OPL-${parsed.dateKey}-${seq}`])];
}

export const RESERVED_TICKETS = new Set(["OPL261031365", "OPL261030368", "OPL261027102"]);
