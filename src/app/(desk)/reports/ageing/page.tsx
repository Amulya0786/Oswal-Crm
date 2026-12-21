import Link from "next/link";
import { getScope } from "@/server/auth";
import { loadAgeingReport } from "@/server/ageing-report";
import { portalLabel } from "@/lib/portal";

export const metadata = { title: "Daily ageing" };

export default async function AgeingReportPage() {
  const { user } = await getScope();
  if (!user?.caps.report && !user?.caps.analytics) return <p>Reports are not part of your desk.</p>;
  const report = await loadAgeingReport();
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Daily Portal &amp; State Ageing Sheet</h1>
          <p className="muted">{report.reconciled ? "Reconciled. Pending totals match both ageing views. Closed tickets are counted apart." : `${report.broken} rows do not reconcile.`}</p>
        </div>
        <div className="filters">
          <a className="btn export-btn" href="/api/desk/ageing-report?format=xlsx">Excel</a>
          <a className="btn line" href="/api/desk/ageing-report?format=pdf">PDF</a>
          <Link className="btn line" href="/reports">Reports</Link>
        </div>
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
                <td className="num">{Number(row.b30)}</td>
                <td className="num">{Number(row.total)}</td>
                <td className="num">{Number(row.closed)}</td>
              </tr>
            ))}
          </tbody>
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
                <td className="num">{Number(row.p8)}</td>
                <td className="num">{Number(row.total)}</td>
                <td className="num">{Number(row.closed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!report.matrix.length && <p>No complaints in this view.</p>}
    </div>
  );
}
