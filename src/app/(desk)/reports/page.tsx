import Link from "next/link";

export const metadata = { title: "Reports" };

const REPORTS = [
  ["/reports/ageing", "Daily Ageing & State/Brand MIS", "Daily ageing, state and district MIS, and the daily summary. Excel and PDF."],
  ["/counters/state", "Ticket Counter", "State and brand ticket counts, with ageing buckets and sticky totals."],
  ["/reports/portal-penalty", "Govt Portal Penalty & Reconciliation", "Penalty and SLA, the reconciliation queue, and portal ticket details."],
  ["/reports/breakdown", "Complaints Breakdown", "Group complaints by state, brand, category, product, nature, problem, or call type."],
  ["/reports/technicians", "Technician & Service Centre Performance", "Closures, first-time fix, reopen count, and call details."],
  ["/reports/quality", "Repeat Complaints & Quality", "Repeat rate and customers with 3 or more complaints."],
] as const;

export default function ReportsPage() {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="muted">Six executive reports for the service desk.</p>
        </div>
      </div>
      <div className="cards">
        {REPORTS.map(([href, title, blurb]) => (
          <Link key={href} href={href} className="report-card feature">
            <b>{title}</b>
            <p>{blurb}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
