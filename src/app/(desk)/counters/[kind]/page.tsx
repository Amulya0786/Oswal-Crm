import Link from "next/link";
import { notFound } from "next/navigation";
import { getScope } from "@/server/auth";
import { ticketCounters, type CounterRow } from "@/server/counters";

export const metadata = { title: "Ticket counter" };

function href(kind: "state" | "brand" | "district", row: CounterRow, extra: Record<string, string>) {
  const params = new URLSearchParams(extra);
  if (row.id) params.set(kind === "state" ? "stateId" : kind === "district" ? "districtId" : "brandId", row.id);
  return `/complaints?${params.toString()}`;
}

function n(value: number) {
  return Number(value || 0);
}

export default async function CounterPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "state" && kind !== "brand" && kind !== "district") notFound();
  const { user, scope } = await getScope();
  if (!user) return null;
  const rows = await ticketCounters(user, scope, kind);
  const title = kind === "state" ? "State wise Ticket Counter Report" : kind === "district" ? "District wise Ticket Counter Report" : "Brand wise Ticket Counter Report";
  const totals = rows.reduce((sum, row) => ({
    b07: sum.b07 + n(row.b07),
    b815: sum.b815 + n(row.b815),
    b1630: sum.b1630 + n(row.b1630),
    b30: sum.b30 + n(row.b30),
    pendingToday: sum.pendingToday + n(row.pendingToday),
    closedToday: sum.closedToday + n(row.closedToday),
    happyToday: sum.happyToday + n(row.happyToday),
    totalPending: sum.totalPending + n(row.totalPending),
  }), { b07: 0, b815: 0, b1630: 0, b30: 0, pendingToday: 0, closedToday: 0, happyToday: 0, totalPending: 0 });
  const csv = [
    ["Sr.No", kind === "state" ? "State" : kind === "district" ? "District" : "Brand", "0-7", "8-15", "16-30", "30+", "Pending Today", "Closed Today", "Happy Calling Today", "Total Pending"].join(","),
    ...rows.map((row, index) => [index + 1, `"${row.label.replace(/"/g, "")}"`, n(row.b07), n(row.b815), n(row.b1630), n(row.b30), n(row.pendingToday), n(row.closedToday), n(row.happyToday), n(row.totalPending)].join(",")),
  ].join("\n");
  return (
    <div>
      <nav className="view-tabs">
        <Link className={kind === "state" ? "active" : ""} href="/counters/state">State</Link>
        <Link className={kind === "brand" ? "active" : ""} href="/counters/brand">Brand</Link>
        <Link className={kind === "district" ? "active" : ""} href="/counters/district">District</Link>
      </nav>
      <div className="page-head">
        <h1>Ticket Counter · {kind === "state" ? "State" : kind === "district" ? "District" : "Brand"}</h1>
        <a className="btn export-btn" download={`${kind}-ticket-counter.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Export Data</a>
      </div>
      <div className="summary-strip">
        <div className="kpi-card"><em>Total Pending</em><b>{totals.totalPending}</b><small>All rows</small></div>
        <div className="kpi-card red"><em>&gt;30 Days</em><b>{totals.b30}</b><small>Ageing</small></div>
        <div className="kpi-card"><em>Closed Today</em><b>{totals.closedToday}</b><small>Current day</small></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sr.No</th>
              <th>{kind === "state" ? "State" : kind === "district" ? "District" : "Brand"}</th>
              <th>Pending 0-7 Days</th>
              <th>Pending 8-15 Days</th>
              <th>Pending 16-30 Days</th>
              <th>Pending 30+ Days</th>
              <th>Pending Today Calls</th>
              <th>Closed Today</th>
              <th>Happy Calling Today</th>
              <th>Total Pending Tickets</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${row.id}-${row.label}`}>
                <td>{index + 1}</td>
                <td>{row.label}</td>
                <td className="num"><Link href={href(kind, row, { ageing: "0-7" })}>{n(row.b07)}</Link></td>
                <td className="num"><Link href={href(kind, row, { ageing: "8-15" })}>{n(row.b815)}</Link></td>
                <td className="num"><Link href={href(kind, row, { ageing: "16-30" })}>{n(row.b1630)}</Link></td>
                <td className={`num ${n(row.b30) > 0 ? "heat-red" : ""}`}><Link href={href(kind, row, { ageing: "30+" })}>{n(row.b30)}</Link></td>
                <td className="num"><Link href={href(kind, row, { booked: "today", statusGroup: "active" })}>{n(row.pendingToday)}</Link></td>
                <td className="num"><Link href={href(kind, row, { closed: "today" })}>{n(row.closedToday)}</Link></td>
                <td className="num"><Link href={href(kind, row, { happy: "today" })}>{n(row.happyToday)}</Link></td>
                <td className="num"><Link href={href(kind, row, { statusGroup: "active" })}>{n(row.totalPending)}</Link></td>
              </tr>
            ))}
            {!!rows.length && (
              <tr className="sl-total">
                <td />
                <td>Total</td>
                <td className="num">{totals.b07}</td>
                <td className="num">{totals.b815}</td>
                <td className="num">{totals.b1630}</td>
                <td className="num">{totals.b30}</td>
                <td className="num">{totals.pendingToday}</td>
                <td className="num">{totals.closedToday}</td>
                <td className="num">{totals.happyToday}</td>
                <td className="num">{totals.totalPending}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No complaints in this view.</p>}
    </div>
  );
}
