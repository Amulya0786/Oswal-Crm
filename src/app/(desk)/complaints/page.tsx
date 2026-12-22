import Link from "next/link";
import { getScope } from "@/server/auth";
import { prisma } from "@/server/db";
import { listComplaints } from "@/server/query";
import { filtersFromRecord } from "@/server/scope";
import { ComplaintFeed } from "@/components/complaint-tools";
import { ComplaintToolbar } from "@/components/complaint-toolbar";
import { AutoBalance } from "@/components/auto-balance";
import { ComplaintsDesk, SplitToggle } from "@/components/complaints-desk";
import { loadDeskOverview } from "@/server/desk-overview";
import { ensureOfficialStates } from "@/server/pincode";
import { ImportBanner } from "@/components/import-banner";
import { CompanyScopeBanner } from "@/components/company-scope-banner";
import { companyScopeLabel } from "@/lib/company-scope";
import { listAssignableEngineers } from "@/server/assignment";
import { canonicalDistrictName } from "@/lib/india-post-places";

export const metadata = { title: "Complaints" };

export default async function ComplaintsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user) return null;
  const sp = await searchParams;
  const filters = filtersFromRecord(sp);
  if (!filters.stateId && typeof sp.state === "string") {
    const named = await prisma.state.findFirst({ where: { name: { equals: sp.state, mode: "insensitive" } }, select: { id: true } });
    if (named) filters.stateId = named.id;
  }
  await ensureOfficialStates();
  const [data, overview, states, districts, engineers, problems, solutions, categories, products, issues, views] = await Promise.all([
    listComplaints(user, scope, filters),
    loadDeskOverview(user, scope),
    prisma.state.findMany({ where: user.role === "STATE_HEAD" ? { id: { in: user.stateIds.length ? user.stateIds : ["none"] } } : {}, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.district.findMany({ where: { active: true, ...(filters.stateId ? { stateId: filters.stateId } : user.role === "STATE_HEAD" ? { stateId: { in: user.stateIds.length ? user.stateIds : ["none"] } } : {}) }, orderBy: { name: "asc" }, select: { id: true, name: true, stateId: true, state: { select: { name: true } } }, take: 400 }),
    listAssignableEngineers(user, user.role === "STATE_HEAD" || user.role === "AREA_MANAGER" ? user.stateIds : (await prisma.state.findMany({ select: { id: true } })).map((row) => row.id)),
    prisma.actualProblem.findMany({ orderBy: { name: "asc" }, take: 30 }),
    prisma.actualSolution.findMany({ orderBy: { name: "asc" }, take: 30 }),
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true }, take: 200 }),
    prisma.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true }, take: 300 }),
    prisma.complaintIssue.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true }, take: 200 }),
    prisma.savedView.findMany({ where: { userId: user.id, entity: "complaints" }, orderBy: { name: "asc" } }),
  ]);
  const search = new URLSearchParams(Object.entries(sp).flatMap(([key, value]) => typeof value === "string" && key !== "page" && key !== "cursor" ? [[key, value]] : [])).toString();
  const allOpen = !filters.status && !filters.penalty && !filters.video && !filters.today && !filters.insuranceOld && (filters.statusGroup === "active" || !filters.statusGroup);
  const districtOptions = districts.map((row) => ({ id: row.id, name: canonicalDistrictName(row.state.name, row.name) || row.name }));
  const filterEngineers = engineers
    .filter((row) => !filters.stateId || row.stateId === filters.stateId)
    .map((row) => ({ id: row.id, name: row.name }));
  return (
    <div className="complaints-desk">
      <ImportBanner />
      <CompanyScopeBanner label={companyScopeLabel(scope, user.companies)} canReset={scope !== "all" && user.companyIds.length > 1} />
      <ComplaintsDesk rows={data.rows}>
        <div className="complaints-tier complaints-head">
          <div className="complaints-title">
            <h1>Complaints</h1>
            <span className="metric-chip">₹{overview.exposure} Exposure</span>
            <span className="metric-chip">{overview.stale} Stale &gt;5d</span>
          </div>
          <div className="complaints-actions">
            {filters.status === "OPEN" && user.caps.assign && <AutoBalance />}
            <SplitToggle />
            {user.caps.export && <a className="btn desk-action" href={`/api/desk/complaints-xlsx?${search}`}>Export Excel</a>}
          </div>
        </div>
        <nav className="view-tabs desk-tabs" aria-label="Complaint queues">
          <Link className={allOpen ? "active" : ""} href="/complaints?statusGroup=active">All Open <b>{overview.allOpen}</b></Link>
          <Link className={filters.status === "OPEN" ? "active" : ""} href="/complaints?status=OPEN">Unassigned <b>{overview.unassigned}</b></Link>
          <Link className={filters.today === "1" ? "active" : ""} href="/complaints?today=1">Needs Action Today <b>{overview.today}</b></Link>
          <Link className={filters.penalty === "1" ? "active" : ""} href="/complaints?penalty=1">Penalty Risk <b>{overview.penaltyRisk}</b></Link>
          <Link className={filters.video === "pending" ? "active" : ""} href="/complaints?video=pending">Video Pending <b>{overview.videoPending}</b></Link>
          <Link className={filters.insuranceOld === "1" ? "active" : ""} href="/complaints?insuranceOld=1">Insurance &gt;30d <b>{overview.insuranceOld}</b></Link>
          <Link className={filters.status === "CLOSED" ? "active" : ""} href="/complaints?status=CLOSED">Closed <b>{overview.closed}</b></Link>
          <details className="more-views">
            <summary>More ▾</summary>
            <Link href="/complaints?status=HAPPY_CALLING">Happy Calling</Link>
            {user.caps.happy && <Link href="/happy-calling">Happy Calling desk</Link>}
            <Link href="/complaints?status=CANCELLED">Cancelled</Link>
            <Link href="/complaints?archived=only">Archived</Link>
            <Link href="/complaints?status=PENDING_CLOSURE">Pending Closure</Link>
          </details>
        </nav>
        <ComplaintToolbar
          filters={filters}
          states={states}
          districts={districtOptions}
          engineers={filterEngineers}
          categories={categories}
          products={products}
          issues={issues}
          views={views}
          advanced={sp.advanced === "1"}
        />
      </ComplaintsDesk>
      <ComplaintFeed key={search} initial={data.rows} nextCursor={data.nextCursor} search={search} engineers={engineers} problems={problems} solutions={solutions} can={user.caps} whatsapp={user.role !== "CALL_CENTRE"} total={data.total} page={data.page} pageSize={data.pageSize} />
    </div>
  );
}
