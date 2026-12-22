import Link from "next/link";
import { getScope } from "@/server/auth";
import { loadPenaltyMonitor } from "@/server/portal-monitor";
import { prisma } from "@/server/db";
import { PORTALS, portalLabel } from "@/lib/portal";
import { PenaltyRuleForm } from "@/components/penalty-rule-form";
import { loadReconciliation } from "@/server/portal-monitor";
import { ReconcileActions } from "@/components/reconcile-actions";
import { runReport } from "@/server/reports";
import { filtersFromRecord } from "@/server/scope";
import { ensureOfficialStates } from "@/server/pincode";

export const metadata = { title: "Portal Penalty & SLA Monitor" };

export default async function PenaltyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user?.caps.report && !user?.caps.analytics) return <p>Reports are not part of your desk.</p>;
  const sp = await searchParams;
  const portal = typeof sp.portal === "string" ? sp.portal : "";
  const stateId = typeof sp.stateId === "string" ? sp.stateId : "";
  const tab = typeof sp.tab === "string" ? sp.tab : "penalty";
  const detailSlug = portal === "HAREDA" ? "hareda" : portal === "MEDA" ? "meda" : "msedcl";
  await ensureOfficialStates();
  const [data, states, mismatches, details] = await Promise.all([
    loadPenaltyMonitor(user, scope, { portal: portal || undefined, stateId: stateId || undefined }),
    prisma.state.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    tab === "reconciliation" ? loadReconciliation(user, scope, portal || undefined) : Promise.resolve([]),
    tab === "details" ? runReport(detailSlug, user, scope, filtersFromRecord({ ...sp, portal })) : Promise.resolve(null),
  ]);
  const csv = [
    "Ticket,Portal,State,Status,Age,SLA left,Penalty",
    ...data.items.map((row) => [row.ticketNo, row.portal, row.stateName ?? "", row.status, row.penalty?.ageDays ?? "", row.penalty?.remainingDays ?? "", row.penalty?.penaltyRupees ?? 0].join(",")),
  ].join("\n");
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Govt Portal Penalty &amp; Reconciliation</h1>
          <p className="muted">Penalty and SLA, the reconciliation queue, and portal ticket details.</p>
        </div>
        <a className="btn export-btn" download="portal-penalty.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>Export Data</a>
      </div>
      <div className="summary-strip">
        <div className="kpi-card red"><em>Total ₹ Penalty Exposure</em><b>₹{data.exposure}</b><small>Open portal tickets</small></div>
        <div className="kpi-card"><em>Tickets on this list</em><b>{data.items.length}</b><small>Open, assigned, or pending</small></div>
        <div className="kpi-card amber"><em>Overdue</em><b>{data.items.filter((row) => row.penalty?.overdue).length}</b><small>Past SLA</small></div>
      </div>
      <nav className="view-tabs">
        <Link className={tab === "penalty" ? "active" : ""} href={`/reports/portal-penalty?tab=penalty${portal ? `&portal=${portal}` : ""}`}>Penalty &amp; SLA</Link>
        <Link className={tab === "reconciliation" ? "active" : ""} href={`/reports/portal-penalty?tab=reconciliation${portal ? `&portal=${portal}` : ""}`}>Reconciliation Queue</Link>
        <Link className={tab === "details" ? "active" : ""} href={`/reports/portal-penalty?tab=details${portal ? `&portal=${portal}` : ""}`}>Portal Details</Link>
      </nav>
      <form className="filters sl-filter-card">
        <input type="hidden" name="tab" value={tab} />
        <label className="stack">Portal
          <select name="portal" defaultValue={portal}>
            <option value="">All portals</option>
            {PORTALS.filter((item) => item.id !== "NONE").map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="stack">State
          <select name="stateId" defaultValue={stateId}>
            <option value="">All states</option>
            {states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}
          </select>
        </label>
        <button className="btn sl-search">Search</button>
      </form>
      {tab === "reconciliation" && (
        <>
          <ReconcileActions ids={mismatches.map((row) => row.id)} canMark={user.caps.close || user.caps.note} />
          <div className="table-wrap">
            <table>
              <thead><tr><th>Comp. No</th><th>Portal</th><th>Internal status</th><th>Portal status</th><th>State</th><th>Flag</th></tr></thead>
              <tbody>
                {mismatches.map((row) => (
                  <tr key={row.id}>
                    <td data-label="Comp. No"><Link className="mono" href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</Link></td>
                    <td data-label="Portal">{portalLabel(row.portal)}</td>
                    <td data-label="Internal status">{row.status}</td>
                    <td data-label="Portal status">{row.portalStatus || "Open"}</td>
                    <td data-label="State">{row.stateName ?? "—"}</td>
                    <td data-label="Flag">Portal Closure Pending / Mismatch</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!mismatches.length && <p>No portal mismatches in this view.</p>}
        </>
      )}
      {tab === "details" && (
        <div className="table-wrap">
          <table>
            <thead><tr>{(details?.columns ?? []).map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
            <tbody>
              {((details?.rows ?? []) as Record<string, string | number>[]).map((row, index) => (
                <tr key={index}>{(details?.columns ?? []).map((column) => <td key={column.key} data-label={column.label}>{String(row[column.key] ?? "")}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "penalty" && user.caps.masterWrite && <PenaltyRuleForm rules={data.rules} />}
      {tab === "penalty" && <div className="table-wrap">
        <table>
          <thead><tr><th>Comp. No</th><th>Portal</th><th>State</th><th>Status</th><th>Age</th><th>SLA left</th><th>Alert</th><th>Penalty</th></tr></thead>
          <tbody>
            {data.items.map((row) => (
              <tr key={row.id}>
                <td><Link className="mono" href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</Link></td>
                <td>{portalLabel(row.portal)}{row.portalNo ? ` · ${row.portalNo}` : ""}</td>
                <td>{row.stateName ?? "—"}</td>
                <td>{row.status}</td>
                <td className="num">{row.penalty?.ageDays ?? "—"}</td>
                <td className="num">{row.penalty ? `${row.penalty.remainingDays}d` : "—"}</td>
                <td>{row.penalty?.badges.join(" · ") || "On track"}</td>
                <td className={`num ${(row.penalty?.penaltyRupees ?? 0) > 0 ? "heat-red" : ""}`}>₹{row.penalty?.penaltyRupees ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      {tab === "penalty" && !data.items.length && <p>No open portal tickets in this view.</p>}
    </div>
  );
}
