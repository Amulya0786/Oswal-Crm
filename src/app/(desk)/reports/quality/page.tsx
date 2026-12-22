import { getScope } from "@/server/auth";
import { runReport } from "@/server/reports";
import { filtersFromRecord } from "@/server/scope";

export const metadata = { title: "Repeat complaints" };

export default async function QualityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user?.caps.report) return <p>You do not have reports.</p>;
  const sp = await searchParams;
  const filters = filtersFromRecord(sp);
  const [rate, customers] = await Promise.all([
    runReport("repeat-rate", user, scope, filters),
    runReport("repeat-customers", user, scope, filters),
  ]);
  const rateRows = (rate?.rows ?? []) as Record<string, string | number>[];
  const customerRows = (customers?.rows ?? []) as Record<string, string | number>[];
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Repeat Complaints &amp; Quality</h1>
          <p className="muted">Repeat failures and customers with 3 or more complaints.</p>
        </div>
        <a className="btn export-btn" href="/api/desk/report-export?slug=repeat-rate">Excel</a>
      </div>
      <div className="summary-strip">
        <div className="kpi-card"><em>Repeat slices</em><b>{rateRows.length}</b><small>Product, model, technician, district</small></div>
        <div className="kpi-card red"><em>Customers with 3+</em><b>{customerRows.length}</b><small>Repeat callers</small></div>
        <div className="kpi-card amber"><em>Repeat tickets</em><b>{customerRows.reduce((sum, row) => sum + Number(row.repeats ?? 0), 0)}</b><small>On those customers</small></div>
      </div>
      <h2>Repeat rate</h2>
      <QualityTable columns={rate?.columns ?? []} rows={rateRows} />
      <h2>Customers with 3+ complaints</h2>
      <QualityTable columns={customers?.columns ?? []} rows={customerRows} />
    </div>
  );
}

function QualityTable({ columns, rows }: { columns: { key: string; label: string }[]; rows: Record<string, string | number>[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>{columns.map((column) => <td key={column.key} data-label={column.label}>{String(row[column.key] ?? "")}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
