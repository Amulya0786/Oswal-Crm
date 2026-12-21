import Link from "next/link";
import { getScope } from "@/server/auth";
import { homeSnapshot } from "@/server/home";
import { prisma } from "@/server/db";
import { formatNumber } from "@/lib/time";
import { ImportBanner } from "@/components/import-banner";
import { cookies } from "next/headers";
import { phrase } from "@/lib/desk-copy";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user) return null;
  const sp = await searchParams;
  const requested = typeof sp.view === "string" ? sp.view : "";
  const stateName = typeof sp.state === "string" ? sp.state : "";
  const denied = typeof sp.denied === "string" ? sp.denied : "";
  const view = user.role === "CALL_CENTRE"
    ? "desk"
    : user.role === "OEM_PARTNER"
      ? "oem"
      : user.role === "STATE_HEAD" || (user.role === "ADMIN" && requested === "state")
        ? "state"
        : "director";
  const states = view === "state" && user.role === "ADMIN"
    ? await prisma.state.findMany({ orderBy: { name: "asc" }, select: { name: true } })
    : [];
  const data = await homeSnapshot(user, scope, view === "state" ? stateName || null : null);
  const lang = (await cookies()).get("oswal_lang")?.value === "hi" ? "hi" : "en";
  const t = (text: string) => phrase(lang, text);
  const places = data.places ?? [];
  const trend = data.trend ?? [];
  const ageing = data.ageing ?? [];
  const companies = data.companies ?? [];
  const technicians = data.technicians ?? [];
  const kpi = data.kpi ?? { booked: 0, closed: 0, pending: 0, open: 0, assigned: 0, held: 0, overdue: 0, repeats: 0, happy: 0, rating: 0, first_contact: 0, logged_month: 0, closed_month: 0, happy_month: 0, cancel_month: 0, happy_today: 0, cancel_today: 0, breakdown: 0, installation: 0, insurance: 0, mobile: 0 };
  const max = Math.max(1, ...places.map((row) => row.open));
  const trendMax = Math.max(1, ...trend.map((row) => row.booked));
  return (
    <div>
      <ImportBanner />
      {denied && <div className="banner">That page is not part of your desk.</div>}
      <div className="page-head sl-dash-tools">
        <div className="filters">
          {user.role === "ADMIN" && <Link className={view === "director" ? "btn" : "btn line"} href="/">All India</Link>}
          {user.role === "ADMIN" && <Link className={view === "state" ? "btn" : "btn line"} href="/?view=state">State</Link>}
        </div>
      </div>
      {view === "state" && user.role === "ADMIN" && (
        <form className="filters" method="get">
          <input type="hidden" name="view" value="state" />
          <select name="state" defaultValue={stateName}>
            <option value="">All states in this view</option>
            {states.map((state) => <option key={state.name} value={state.name}>{state.name}</option>)}
          </select>
          <button className="btn line">Show</button>
        </form>
      )}
      <div className="sl-tiles">
        <DashTile href="/complaints?statusGroup=active" title="Total Pending Complaints" value={kpi.pending} note="(Till Now)" icon="warn" />
        <DashTile href="/complaints?status=OPEN" title="Total Open Complaints" value={kpi.open ?? 0} note="(Till Now)" icon="clock" />
        <DashTile href="/complaints?status=ASSIGNED" title="Assigned Complaints" value={kpi.assigned ?? 0} note="(Till Now)" icon="people" />
        <DashTile href="/complaints?status=PENDING" title="Pending Complaints" value={kpi.held ?? 0} note="(Till Now)" icon="clip" />
        <DashTile href="/complaints?booked=month" title="Total Login Complaints" value={kpi.logged_month ?? data.monthBooked ?? 0} note="(Current Month)" icon="phone" />
        <DashTile href="/complaints?closed=month" title="Closed Complaints" value={kpi.closed_month ?? 0} note="(Current Month)" icon="stars" />
        <DashTile href="/complaints?happy=month" title="Happy Calling Done" value={kpi.happy_month ?? 0} note="(Current Month)" icon="stars" />
        <DashTile href="/complaints?cancelled=month" title="Cancelled Complaints" value={kpi.cancel_month ?? 0} note="(Current Month)" icon="cancel" />
        <DashTile href="/complaints?statusGroup=active&callType=BREAKDOWN" title="Total Pending Breakdown Complaints" value={kpi.breakdown ?? 0} note="(Till Now)" icon="gear" />
        <DashTile href="/complaints?statusGroup=active&callType=INSTALLATION" title="Total Pending Installation Complaints" value={kpi.installation ?? 0} note="(Till Now)" icon="gear" />
        <DashTile href="/complaints?statusGroup=active&callType=INSURANCE" title="Total Pending Insurance Complaints" value={kpi.insurance ?? 0} note="(Till Now)" icon="gear" />
        <DashTile href="/complaints?statusGroup=active&callType=MOBILE_APP" title="Total Pending Mobile Application Complaints" value={kpi.mobile ?? 0} note="(Till Now)" icon="gear" />
        <DashTile href="/complaints?booked=today" title="Today Login Complaints" value={kpi.booked} note="(Current day)" icon="phone" />
        <DashTile href="/complaints?closed=today" title="Today Closed Complaints" value={kpi.closed} note="(Current day)" icon="stars" />
        <DashTile href="/complaints?happy=today" title="Today Happy Calling Done" value={kpi.happy_today ?? 0} note="(Current day)" icon="stars" />
        <DashTile href="/complaints?cancelled=today" title="Today Cancelled Complaints" value={kpi.cancel_today ?? 0} note="(Current day)" icon="cancel" />
      </div>
      <p className="sl-sla">
        <Link href="/complaints?breach=1">SLA overdue {formatNumber(kpi.overdue)}</Link>
        <Link href="/complaints?statusGroup=active">First contact overdue {formatNumber(kpi.first_contact ?? 0)}</Link>
      </p>
      {view === "desk" && (
        <div className="grid-2" style={{ marginTop: 16 }}>
          <Queue title="Booked today" rows={data.todayBooked ?? []} />
          <Queue title="Pending" rows={data.followUps ?? []} />
          <Queue title="Happy calling" rows={data.happyQueue ?? []} />
        </div>
      )}
      {view !== "desk" && (
        <div className="grid-2" style={{ marginTop: 16 }}>
          <section className="panel">
            <p className="section-label">{view === "state" ? "Districts" : "States"}</p>
            {!!places.length && (
              <table>
                <thead><tr><th>Place</th><th className="num">Open</th><th className="num">Overdue</th><th className="num">Assigned</th><th className="num">Unassigned</th></tr></thead>
                <tbody>{places.map((row) => <tr key={row.label}><td>{row.label}</td><td className="num">{formatNumber(row.open)}</td><td className="num">{formatNumber(row.overdue)}</td><td className="num">{formatNumber(row.assigned ?? 0)}</td><td className="num">{formatNumber(row.unassigned ?? 0)}</td></tr>)}</tbody>
              </table>
            )}
          </section>
          <section className="panel">
            <p className="section-label">Ageing</p>
            {!!ageing.length && <table><tbody>{["0–7 days", "8–15 days", "16–30 days", "30+ days"].map((label) => {
              const row = ageing.find((item) => item.label === label);
              return <tr key={label}><td>{label}</td><td className="num">{formatNumber(row?.n ?? 0)}</td></tr>;
            })}</tbody></table>}
            <p className="section-label">Pumps and Solar</p>
            {companies.map((row) => <p key={row.label}>{row.label} · {formatNumber(row.n)} open</p>)}
            <p>SLA overdue · {formatNumber(kpi.overdue)} · First contact overdue · {formatNumber(kpi.first_contact ?? 0)}</p>
          </section>
          <section className="panel">
            <p className="section-label">Technician workload</p>
            {technicians.map((row) => <p key={row.label}>{row.label} · {formatNumber(row.n)} open</p>)}
          </section>
          <section className="panel">
            <p className="section-label">Call type</p>
            {!!(data.byCall ?? []).length && <table><tbody>{(data.byCall ?? []).map((row) => <tr key={row.label}><td>{row.label}</td><td className="num">{formatNumber(row.n)}</td></tr>)}</tbody></table>}
            <p className="section-label">Status</p>
            {!!(data.byStatus ?? []).length && <table><tbody>{(data.byStatus ?? []).map((row) => <tr key={row.label}><td>{row.label}</td><td className="num">{formatNumber(row.n)}</td></tr>)}</tbody></table>}
            <p className="section-label">Latest open</p>
            {(data.latest ?? []).map((row) => <p key={row.id}><Link href={`/complaints/${row.id}`}>{row.ticketNo}</Link> · {row.customerName} · {row.stateName}</p>)}
          </section>
          <section className="panel">
            <h2>30-day bookings</h2>
            {trend.map((row) => (
              <div key={String(row.day)} className="bar-row">
                <span>{new Date(row.day).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</span>
                <span className="bar-track"><span style={{ width: `${(row.booked / trendMax) * 100}%` }} /></span>
                <b>{formatNumber(row.booked)}</b>
              </div>
            ))}
            {!trend.length && <p>No bookings in 30 days.</p>}
          </section>
        </div>
      )}
    </div>
  );
}

function DashTile({ href, title, value, note, icon }: { href: string; title: string; value: number; note: string; icon: string }) {
  return (
    <Link className="sl-tile" href={href}>
      <span className="sl-tile-copy">
        <em>{title}</em>
        <b>{Number(value || 0)}</b>
        <small>{note}</small>
      </span>
      <span className={`sl-tile-icon sl-icon-${icon}`} aria-hidden="true" />
    </Link>
  );
}

function Queue({ title, rows }: { title: string; rows: { id: string; ticketNo: string; customerName: string }[] }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {rows.map((row) => <p key={row.id}><Link href={`/complaints/${row.id}`}>{row.ticketNo}</Link> · {row.customerName}</p>)}
      {!rows.length && <p>None.</p>}
    </section>
  );
}
