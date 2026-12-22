import Link from "next/link";
import { getScope } from "@/server/auth";
import { runReport } from "@/server/reports";
import { filtersFromRecord } from "@/server/scope";

export const metadata = { title: "Complaints Breakdown" };

const GROUPS = [
  ["state", "State", "state-count"],
  ["brand", "Brand", "brand-count"],
  ["category", "Category", "category"],
  ["product", "Product", "product"],
  ["nature", "Nature", "nature"],
  ["problem", "Problem", "problem"],
  ["callType", "Call Type", "pending-call-type"],
] as const;

export default async function BreakdownPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user?.caps.report) return <p>You do not have reports.</p>;
  const sp = await searchParams;
  const group = typeof sp.group === "string" ? sp.group : "state";
  const selected = GROUPS.find((item) => item[0] === group) ?? GROUPS[0];
  const report = await runReport(selected[2], user, scope, filtersFromRecord(sp));
  const rows = (report?.rows ?? []) as Record<string, string | number>[];
  const columns = report?.columns ?? [];
  const ticketTotal = rows.reduce((sum, row) => sum + Number(row.tickets ?? row.open ?? 0), 0);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Complaints Breakdown</h1>
          <p className="muted">One table, grouped the way the desk needs.</p>
        </div>
        <a className="btn export-btn" href={`/api/desk/report-export?slug=${selected[2]}`}>Excel</a>
      </div>
      <div className="summary-strip">
        <div className="kpi-card"><em>Rows</em><b>{rows.length}</b><small>{selected[1]}</small></div>
        <div className="kpi-card"><em>Tickets</em><b>{ticketTotal}</b><small>In this grouping</small></div>
        <div className="kpi-card amber"><em>Group by</em><b>{selected[1]}</b><small>Change below</small></div>
      </div>
      <form className="filters sl-filter-card">
        <label className="stack">Group by
          <select name="group" defaultValue={selected[0]}>
            {GROUPS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <button className="btn sl-search">Show</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>{columns.map((column) => <td key={column.key} className={typeof row[column.key] === "number" ? "num" : ""} data-label={column.label}>{String(row[column.key] ?? "")}</td>)}</tr>
            ))}
          </tbody>
          <tfoot><tr className="sl-total"><td>Total</td><td className="num">{ticketTotal}</td><td colSpan={Math.max(0, columns.length - 2)} /></tr></tfoot>
        </table>
      </div>
      <p><Link href="/reports">Reports</Link></p>
    </div>
  );
}
