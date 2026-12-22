import Link from "next/link";
import { getScope } from "@/server/auth";
import { homeSnapshot } from "@/server/home";
import { loadDeskOverview } from "@/server/desk-overview";
import { formatNumber } from "@/lib/time";
import { ImportBanner } from "@/components/import-banner";
import { CompanyScopeBanner } from "@/components/company-scope-banner";
import { companyScopeLabel } from "@/lib/company-scope";
import { portalLabel } from "@/lib/portal";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user) return null;
  const sp = await searchParams;
  const denied = typeof sp.denied === "string" ? sp.denied : "";
  const [data, overview] = await Promise.all([
    homeSnapshot(user, scope, null),
    loadDeskOverview(user, scope),
  ]);
  const kpi = data.kpi ?? { booked: 0, closed: 0, pending: 0, open: 0, assigned: 0, held: 0, happy_today: 0, closed_month: 0 };
  const places = [...(data.places ?? [])].sort((a, b) => b.open - a.open);
  const top = places.slice(0, 3);
  const other = places.slice(3).reduce((sum, row) => sum + row.open, 0);
  const stateTiles = [
    ...top.map((row) => ({ label: row.label || "Unassigned state", value: row.open, href: `/complaints?statusGroup=active&state=${encodeURIComponent(row.label)}` })),
    { label: "Other States", value: other, href: "/complaints?statusGroup=active" },
  ];

  return (
    <div>
      <ImportBanner />
      <CompanyScopeBanner label={companyScopeLabel(scope, user.companies)} canReset={scope !== "all" && user.companyIds.length > 1} />
      {denied && <div className="banner">That page is not part of your desk.</div>}
      {(overview.penaltyRisk > 0 || overview.videoPending > 0) && (
        <div className="penalty-banner">
          <span>
            Govt penalty alert: {formatNumber(overview.penaltyRisk)} penalty-risk sites
            {overview.videoPending ? ` · ${formatNumber(overview.videoPending)} MSEDCL videos pending` : ""}.
          </span>
          <Link className="btn" href={overview.penaltyRisk ? "/reports/portal-penalty" : "/complaints?video=pending"}>Open the queue</Link>
        </div>
      )}
      <div className="page-head">
        <div>
          <p className="kicker">Service desk</p>
          <h1>Dashboard</h1>
        </div>
      </div>
      <div className="kpi-bands">
        <section className="kpi-band">
          <h2>Live Backlog</h2>
          <div className="kpi-grid">
            <Kpi href="/complaints?statusGroup=active" title="Total Pending" value={kpi.pending} note="Open, assigned, and pending" tone="red" />
            <Kpi href="/complaints?status=OPEN" title="Open / Unassigned" value={kpi.open ?? 0} note="Waiting for assignment" tone="amber" />
            <Kpi href="/complaints?status=ASSIGNED" title="Assigned" value={kpi.assigned ?? 0} note="With a technician" tone="blue" />
            <Kpi href="/complaints?status=PENDING" title="Pending" value={kpi.held ?? 0} note="On hold" tone="amber" />
          </div>
        </section>
        <section className="kpi-band">
          <h2>Today &amp; This Month</h2>
          <div className="kpi-grid">
            <Kpi href="/complaints?booked=today" title="Logged Today" value={kpi.booked} note="Current day" />
            <Kpi href="/complaints?closed=today" title="Closed Today" value={kpi.closed} note="Current day" />
            <Kpi href="/complaints?happy=today" title="Happy Calling" value={kpi.happy_today ?? 0} note="Current day" />
            <Kpi href="/complaints?closed=month" title="Month Closed" value={kpi.closed_month ?? 0} note="Current month" />
          </div>
        </section>
        <section className="kpi-band">
          <h2>Govt Penalty Exposure</h2>
          <div className="kpi-grid">
            <Kpi href="/complaints?penalty=1" title="Penalty Risk Sites" value={overview.penaltyRisk} note="Approaching, overdue, or accruing" tone="red" />
            <Kpi href="/reports/portal-penalty" title="Est. ₹ Exposure" value={overview.exposure} note="Open portal tickets" tone="red" money />
            <Kpi href="/complaints?video=pending" title="Video Pending MSEDCL" value={overview.videoPending} note="Site video not on file" tone="amber" />
            <Kpi href="/complaints?insuranceOld=1" title="Insurance >30d" value={overview.insuranceOld} note="Open insurance calls" tone="amber" />
          </div>
        </section>
        <section className="kpi-band">
          <h2>State-wise Pending</h2>
          <div className="kpi-grid">
            {stateTiles.map((tile) => <Kpi key={tile.label} href={tile.href} title={tile.label} value={tile.value} note="Pending now" />)}
          </div>
        </section>
      </div>
      <div className="exec-row">
        <section className="panel">
          <div className="page-head">
            <h2>State-wise Summary</h2>
            <span className="detail-actions-row">
              <a className="btn line" href="/api/desk/ageing-report?format=xlsx">Excel</a>
              <a className="btn line" href="/api/desk/ageing-report?format=pdf">PDF</a>
            </span>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>State</th><th>Total Pending</th><th>Unassigned</th><th>Assigned</th><th>Pending</th><th>Overdue</th></tr></thead>
              <tbody>
                {places.map((row) => (
                  <tr key={row.label}>
                    <td data-label="State"><Link href={`/complaints?statusGroup=active&state=${encodeURIComponent(row.label)}`}>{row.label}</Link></td>
                    <td className="num" data-label="Total Pending">{formatNumber(row.open)}</td>
                    <td className="num" data-label="Unassigned">{formatNumber(row.unassigned ?? 0)}</td>
                    <td className="num" data-label="Assigned">{formatNumber(row.assigned ?? 0)}</td>
                    <td className="num" data-label="Pending">{formatNumber(row.held ?? 0)}</td>
                    <td className={`num ${row.overdue > 0 ? "heat-red" : ""}`} data-label="Overdue">{formatNumber(row.overdue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!places.length && <p>No pending complaints by state.</p>}
        </section>
        {user.role === "ADMIN" && (
          <section className="panel">
            <div className="page-head"><h2>State Head Performance</h2></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>State</th><th>Pending</th><th>Unassigned</th><th>Assigned</th><th>Overdue</th></tr></thead>
                <tbody>
                  {places.map((row) => (
                    <tr key={`perf-${row.label}`}>
                      <td><Link href={`/complaints?statusGroup=active&state=${encodeURIComponent(row.label)}`}>{row.label}</Link></td>
                      <td className="num">{formatNumber(row.open)}</td>
                      <td className="num">{formatNumber(row.unassigned ?? 0)}</td>
                      <td className="num">{formatNumber(row.assigned ?? 0)}</td>
                      <td className="num">{formatNumber(row.overdue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <section className="panel">
          <div className="page-head">
            <h2>Penalty Risk Queue</h2>
            <Link className="btn line" href="/reports/portal-penalty">Monitor</Link>
          </div>
          {overview.queue.map((row) => (
            <p key={row.id}>
              <Link className="mono" href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</Link>
              {" · "}{portalLabel(row.portal)}
              {" · "}<span className="pill penalty">{row.penalty?.ageDays ?? 0}d · ₹{formatNumber(row.penalty?.penaltyRupees ?? 0)}</span>
            </p>
          ))}
          {!overview.queue.length && <p>No penalty-risk sites right now.</p>}
        </section>
      </div>
    </div>
  );
}

function Kpi({ href, title, value, note, tone, money }: { href: string; title: string; value: number; note: string; tone?: string; money?: boolean }) {
  return (
    <Link className={`kpi-card ${tone ?? ""}`} href={href}>
      <em>{title}</em>
      <b>{money ? `₹${formatNumber(value || 0)}` : formatNumber(value || 0)}</b>
      <small>{note}</small>
    </Link>
  );
}
