import Link from "next/link";
import { getScope } from "@/server/auth";
import { loadAgeingReport } from "@/server/ageing-report";
import { portalLabel } from "@/lib/portal";
import { runReport } from "@/server/reports";
import { prisma } from "@/server/db";
import { ACTIVE_STATUSES } from "@/lib/labels";
import { canonicalDistrictName } from "@/lib/india-post-places";

export const metadata = { title: "Daily ageing" };

export default async function AgeingReportPage() {
  const { user } = await getScope();
  if (!user?.caps.report && !user?.caps.analytics) return <p>Reports are not part of your desk.</p>;
  const { scope } = await getScope();
  const [report, mis] = await Promise.all([
    loadAgeingReport(new Date(), user, scope),
    runReport("state-district-mis", user, scope, {}),
  ]);
  const company = scope === "all" ? (user.role === "ADMIN" ? {} : { companyId: { in: user.companyIds } }) : { companyId: scope };
  const territory = user.role === "STATE_HEAD" ? { stateId: { in: user.stateIds.length ? user.stateIds : ["none"] } } : user.role === "AREA_MANAGER" ? { districtId: { in: user.districtIds.length ? user.districtIds : ["none"] } } : {};
  const [logged, closed, pending] = await Promise.all([
    prisma.complaint.count({ where: { ...company, ...territory, excludeFromMis: false } }),
    prisma.complaint.count({ where: { ...company, ...territory, excludeFromMis: false, status: { in: ["CLOSED", "HAPPY_CALLING"] } } }),
    prisma.complaint.count({ where: { ...company, ...territory, excludeFromMis: false, status: { in: [...ACTIVE_STATUSES] } } }),
  ]);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Daily Ageing &amp; State/Brand MIS</h1>
          <p className="muted">{report.reconciled ? "Reconciled. Pending totals match both ageing views. Closed tickets are counted apart." : `${report.broken} rows do not reconcile.`}</p>
        </div>
        <div className="filters">
          <a className="btn export-btn" href="/api/desk/ageing-report?format=xlsx">Excel</a>
          <a className="btn line" href="/api/desk/ageing-report?format=pdf">PDF</a>
          <Link className="btn line" href="/reports">Reports</Link>
        </div>
      </div>
      <div className="summary-strip">
        <div className="kpi-card"><em>Total Pending</em><b>{report.matrix.reduce((sum, row) => sum + Number(row.total), 0)}</b><small>Both ageing views</small></div>
        <div className="kpi-card red"><em>&gt;30 Days</em><b>{report.matrix.reduce((sum, row) => sum + Number(row.b30), 0)}</b><small>Standard ageing</small></div>
        <div className="kpi-card amber"><em>Portal 8+ Days</em><b>{report.matrix.reduce((sum, row) => sum + Number(row.p8), 0)}</b><small>Portal sheet</small></div>
      </div>
      <h2>Standard ageing · 0–7, 8–15, 16–30, 30+</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>State</th><th>Portal / Brand</th><th>0–7</th><th>8–15</th><th>16–30</th><th>30+</th><th>Pending</th><th>Closed</th></tr></thead>
          <tbody>
            {report.matrix.map((row) => (
              <tr key={`s-${row.state}-${row.partner}-${row.portal}`}>
                <td>{row.state}</td>
                <td>{row.partner} / {portalLabel(row.portal === "UNSET" ? null : row.portal)}</td>
                <td className="num">{Number(row.b07)}</td>
                <td className="num">{Number(row.b815)}</td>
                <td className="num">{Number(row.b1630)}</td>
                <td className={`num ${Number(row.b30) > 0 ? "heat-red" : ""}`}>{Number(row.b30)}</td>
                <td className="num">{Number(row.total)}</td>
                <td className="num">{Number(row.closed)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="sl-total"><td colSpan={2}>Total</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.b07), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.b815), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.b1630), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.b30), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.total), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.closed), 0)}</td></tr></tfoot>
        </table>
      </div>
      <h2>Portal sheet ageing · 0–3, 4–7, 8+</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>State</th><th>Portal / Brand</th><th>0–3</th><th>4–7</th><th>8+</th><th>Pending</th><th>Closed</th></tr></thead>
          <tbody>
            {report.matrix.map((row) => (
              <tr key={`p-${row.state}-${row.partner}-${row.portal}`}>
                <td>{row.state}</td>
                <td>{row.partner} / {portalLabel(row.portal === "UNSET" ? null : row.portal)}</td>
                <td className="num">{Number(row.p03)}</td>
                <td className="num">{Number(row.p47)}</td>
                <td className={`num ${Number(row.p8) > 0 ? "heat-red" : ""}`}>{Number(row.p8)}</td>
                <td className="num">{Number(row.total)}</td>
                <td className="num">{Number(row.closed)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="sl-total"><td colSpan={2}>Total</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.p03), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.p47), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.p8), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.total), 0)}</td><td className="num">{report.matrix.reduce((sum, row) => sum + Number(row.closed), 0)}</td></tr></tfoot>
        </table>
      </div>
      {!report.matrix.length && <p>No complaints in this view.</p>}
      <h2>Daily summary</h2>
      <div className="summary-strip">
        <div className="kpi-card"><em>Logged</em><b>{logged}</b><small>All tickets in scope</small></div>
        <div className="kpi-card"><em>Closed</em><b>{closed}</b><small>Closed or happy calling</small></div>
        <div className="kpi-card amber"><em>Pending</em><b>{pending}</b><small>Still open</small></div>
      </div>
      <h2>District-wise Ageing &amp; SLA</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>State</th><th>District</th><th>Open</th><th>Overdue</th></tr></thead>
          <tbody>
            {((mis?.rows ?? []) as { state: string; district: string; open: number; overdue: number }[]).map((row) => (
              <tr key={`${row.state}-${row.district}`}>
                <td data-label="State">{row.state}</td>
                <td data-label="District">{canonicalDistrictName(row.state, row.district) || row.district}</td>
                <td className="num" data-label="Open">{row.open}</td>
                <td className={`num ${row.overdue > 0 ? "heat-red" : ""}`} data-label="Overdue">{row.overdue}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
