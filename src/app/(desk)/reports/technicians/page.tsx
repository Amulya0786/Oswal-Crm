import Link from "next/link";
import { getScope } from "@/server/auth";
import { runReport } from "@/server/reports";
import { filtersFromRecord } from "@/server/scope";

export const metadata = { title: "Technician performance" };

export default async function TechniciansPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user?.caps.report && !user?.caps.analytics) return <p>You do not have reports.</p>;
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "performance";
  const filters = filtersFromRecord(sp);
  const [performance, fix, reopen, calls] = await Promise.all([
    runReport("technician-performance", user, scope, filters),
    runReport("first-time-fix", user, scope, filters),
    runReport("reopen-technicians", user, scope, filters),
    tab === "calls" ? runReport("technician", user, scope, filters) : Promise.resolve(null),
  ]);
  const perfRows = (performance?.rows ?? []) as Record<string, string | number>[];
  const fixRows = (fix?.rows ?? []) as Record<string, string | number>[];
  const reopenRows = (reopen?.rows ?? []) as Record<string, string | number>[];
  const closed = perfRows.reduce((sum, row) => sum + Number(row.closed ?? 0), 0);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Technician &amp; Service Centre Performance</h1>
          <p className="muted">Closures, first-time fix, reopen count, and call details.</p>
        </div>
        <a className="btn export-btn" href="/api/desk/report-export?slug=technician-performance">Excel</a>
        <a className="btn line" href="/api/desk/report-export?slug=technician-performance&format=pdf">PDF</a>
      </div>
      <nav className="view-tabs">
        <Link className={tab !== "calls" ? "active" : ""} href="/reports/technicians">Performance</Link>
        <Link className={tab === "calls" ? "active" : ""} href="/reports/technicians?tab=calls">Call details</Link>
      </nav>
      <div className="summary-strip">
        <div className="kpi-card"><em>Technicians</em><b>{perfRows.length}</b><small>With assigned work</small></div>
        <div className="kpi-card"><em>Closures</em><b>{closed}</b><small>Closed tickets</small></div>
        <div className="kpi-card amber"><em>Reopens</em><b>{reopenRows.reduce((sum, row) => sum + Number(row.reopened ?? 0), 0)}</b><small>Within 30 days</small></div>
      </div>
      {tab === "calls" ? (
        <ReportTable columns={calls?.columns ?? []} rows={(calls?.rows ?? []) as Record<string, string | number>[]} />
      ) : (
        <>
          <ReportTable columns={performance?.columns ?? []} rows={perfRows} heatKey="overdue" />
          <h2>First-time fix</h2>
          <ReportTable columns={fix?.columns ?? []} rows={fixRows} />
          <h2>Closures that reopen</h2>
          <ReportTable columns={reopen?.columns ?? []} rows={reopenRows} heatKey="reopened" />
        </>
      )}
    </div>
  );
}

function ReportTable({ columns, rows, heatKey }: { columns: { key: string; label: string }[]; rows: Record<string, string | number>[]; heatKey?: string }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>{columns.map((column) => (
              <td key={column.key} className={`${typeof row[column.key] === "number" ? "num" : ""} ${heatKey === column.key && Number(row[column.key]) > 0 ? "heat-red" : ""}`} data-label={column.label}>{String(row[column.key] ?? "")}</td>
            ))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
