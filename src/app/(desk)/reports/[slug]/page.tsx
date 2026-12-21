import Link from "next/link";
import { notFound, redirect } from "next/navigation";

const MERGED: Record<string, string> = {
  "state-count": "/counters/state",
  "brand-count": "/counters/brand",
  msedcl: "/reports/portal-penalty?tab=details&portal=MSEDCL",
  hareda: "/reports/portal-penalty?tab=details&portal=HAREDA",
  meda: "/reports/portal-penalty?tab=details&portal=MEDA",
  category: "/reports/breakdown?group=category",
  nature: "/reports/breakdown?group=nature",
  problem: "/reports/breakdown?group=problem",
  product: "/reports/breakdown?group=product",
  "pending-call-type": "/reports/breakdown?group=callType",
  "complaint-summary": "/reports/breakdown?group=callType",
  "employee-work": "/reports/technicians",
  technician: "/reports/technicians?tab=calls",
  "technician-performance": "/reports/technicians",
  "reopen-technicians": "/reports/technicians",
  "first-time-fix": "/reports/technicians",
  "repeat-rate": "/reports/quality",
  "repeat-customers": "/reports/quality",
  "missing-serial": "/complaints?serialPending=1",
  "state-district-mis": "/reports/ageing",
  mtbf: "/reports",
  "past-service": "/reports",
  "customer-product": "/reports",
};
import { getScope } from "@/server/auth";
import { runReport } from "@/server/reports";
import { filtersFromRecord } from "@/server/scope";
import { formatDay } from "@/lib/time";

export default async function ReportPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user?.caps.report) return <p>You do not have reports.</p>;
  const { slug } = await params;
  if (MERGED[slug]) redirect(MERGED[slug]);
  const sp = await searchParams;
  const report = await runReport(slug, user, scope, filtersFromRecord(sp));
  if (!report) notFound();
  const pages = Math.max(1, Math.ceil(report.total / Math.max(1, report.pageSize)));
  return (
    <div>
      <div className="page-head"><div><h1>{report.title}</h1><p>{report.blurb} · {report.total} rows</p></div></div>
      <form className="filters sl-filter-card">
        <label className="stack">Date From<input name="from" placeholder="dd/mm/yyyy" defaultValue={typeof sp.from === "string" ? sp.from : ""} /></label>
        <label className="stack">To<input name="to" placeholder="dd/mm/yyyy" defaultValue={typeof sp.to === "string" ? sp.to : ""} /></label>
        <button className="btn sl-search">Search</button>
        {user.caps.security && <a className="btn export-btn" href={`/api/desk/report-export?slug=${slug}`}>Export Data</a>}
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr>{report.columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
          <tbody>
            {report.rows.map((row, index) => {
              const cells = row as Record<string, string | number>;
              return (
                <tr key={index}>{report.columns.map((column) => {
                  const value = String(cells[column.key] ?? "");
                  return <td key={column.key} data-label={column.label}>{value.includes("T") && value.length > 16 ? formatDay(value) : value}</td>;
                })}</tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {report.kind === "rows" && (
        <div className="pager">
          {report.page > 1 && <Link href={`?page=${report.page - 1}`}>Previous</Link>}
          <span>{report.page} / {pages}</span>
          {report.page < pages && <Link href={`?page=${report.page + 1}`}>Next</Link>}
        </div>
      )}
    </div>
  );
}
