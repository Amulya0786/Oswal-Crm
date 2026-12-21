import Link from "next/link";
import { getScope } from "@/server/auth";
import { prisma } from "@/server/db";
import { listComplaints } from "@/server/query";
import { filtersFromRecord } from "@/server/scope";
import { ComplaintFeed, SaveView } from "@/components/complaint-tools";
import { AutoBalance } from "@/components/auto-balance";
import { SplitReview } from "@/components/split-review";
import { CALL_TYPES, SOURCES, STATUSES } from "@/lib/labels";
import { PORTALS } from "@/lib/portal";
import { ExportFiltered } from "@/components/export-filtered";
import { formatNumber } from "@/lib/time";
import { ImportBanner } from "@/components/import-banner";
import { loadDeskOverview } from "@/server/desk-overview";
import { ensureOfficialStates } from "@/server/pincode";
import { cookies } from "next/headers";
import { phrase } from "@/lib/desk-copy";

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
    prisma.state.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.district.findMany({ where: { active: true, ...(filters.stateId ? { stateId: filters.stateId } : {}) }, orderBy: { name: "asc" }, select: { id: true, name: true }, take: 400 }),
    prisma.engineer.findMany({ where: scope === "all" ? { active: true } : { active: true, companyId: scope }, orderBy: { name: "asc" }, select: { id: true, name: true }, take: 200 }),
    prisma.actualProblem.findMany({ orderBy: { name: "asc" }, take: 30 }),
    prisma.actualSolution.findMany({ orderBy: { name: "asc" }, take: 30 }),
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true }, take: 200 }),
    prisma.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true }, take: 300 }),
    prisma.complaintIssue.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true }, take: 200 }),
    prisma.savedView.findMany({ where: { userId: user.id, entity: "complaints" }, orderBy: { name: "asc" } }),
  ]);
  const search = new URLSearchParams(Object.entries(sp).flatMap(([key, value]) => typeof value === "string" && key !== "page" && key !== "cursor" ? [[key, value]] : [])).toString();
  const lang = (await cookies()).get("oswal_lang")?.value === "hi" ? "hi" : "en";
  const t = (text: string) => phrase(lang, text);
  return (
    <div>
      <ImportBanner />
      <div className="page-head">
        <div>
          <p className="kicker">Complaint register</p>
          <h1>Complaint&apos;s List · {formatNumber(data.total)}</h1>
        </div>
        {user.caps.book && <Link className="btn" href="/complaints/book">{t("Book")}</Link>}
      </div>
      <nav className="view-tabs" aria-label="Complaint queues">
        <Link className={!filters.status && !filters.penalty && !filters.video && !filters.today && !filters.insuranceOld && (filters.statusGroup === "active" || !filters.statusGroup) ? "active" : ""} href="/complaints?statusGroup=active">All Open <b>{overview.allOpen}</b></Link>
        <Link className={filters.status === "OPEN" ? "active" : ""} href="/complaints?status=OPEN">Unassigned <b>{overview.unassigned}</b></Link>
        <Link className={filters.penalty === "1" ? "active" : ""} href="/complaints?penalty=1">Penalty Risk <b>{overview.penaltyRisk}</b></Link>
        <Link className={filters.video === "pending" ? "active" : ""} href="/complaints?video=pending">Video Pending <b>{overview.videoPending}</b></Link>
        <Link className={filters.insuranceOld === "1" ? "active" : ""} href="/complaints?insuranceOld=1">Insurance &gt;30d <b>{overview.insuranceOld}</b></Link>
        <Link className={filters.status === "CLOSED" ? "active" : ""} href="/complaints?status=CLOSED">Closed <b>{overview.closed}</b></Link>
        <Link className={filters.today === "1" ? "active" : ""} href="/complaints?today=1">Needs Action Today</Link>
        {user.caps.happy && <Link href="/happy-calling">Happy Calling</Link>}
        <details className="more-views">
          <summary>More Views ▾</summary>
          <Link href="/complaints?status=HAPPY_CALLING">Happy Calling</Link>
          <Link href="/complaints?status=CANCELLED">Cancelled</Link>
          <Link href="/complaints?archived=only">Archived</Link>
          <Link href="/complaints?status=PENDING_CLOSURE">Pending Closure</Link>
        </details>
      </nav>
      <div className="summary-strip">
        <span>{data.total} tickets</span>
        <span>{data.rows.filter((row) => row.penaltyRupees > 0).length} Penalty Active</span>
        <span>₹{data.rows.reduce((sum, row) => sum + row.penaltyRupees, 0)} exposure</span>
        <span>{data.rows.filter((row) => row.stale).length} Stale &gt;5d</span>
      </div>
      <nav className="view-tabs" aria-label="Sort presets">
        <Link href={`/complaints?${search ? `${search}&` : ""}sort=penalty`}>Highest ₹ Penalty First</Link>
        <Link href={`/complaints?${search ? `${search}&` : ""}sort=oldest`}>Oldest First</Link>
        <Link href={`/complaints?${search ? `${search}&` : ""}sort=stale`}>Stale &gt;5d</Link>
        <Link href={`/complaints?${search ? `${search}&` : ""}sort=newest`}>Newest First</Link>
        <a className="btn line" href={`/api/desk/complaints-xlsx?${search}`}>Export Excel</a>
      </nav>
      <form className="filter-panel" action="/complaints" id="complaint-filters">
        {filters.reassigned === "1" && <input type="hidden" name="reassigned" value="1" />}
        {filters.penalty === "1" && <input type="hidden" name="penalty" value="1" />}
        {filters.video === "pending" && <input type="hidden" name="video" value="pending" />}
        {filters.insuranceOld === "1" && <input type="hidden" name="insuranceOld" value="1" />}
        {typeof sp.advanced === "string" && <input type="hidden" name="advanced" value="1" />}
        <input type="hidden" name="dateOn" value={filters.dateOn ?? "book"} />
        {filters.serialPending === "1" && <input type="hidden" name="serialPending" value="1" />}
        {filters.audit === "1" && <input type="hidden" name="audit" value="1" />}
        <div className="filter-bar">
          <label className="stack">{t("Search")}<input name="q" aria-label={t("Search")} defaultValue={filters.q ?? ""} autoFocus={sp.advanced === "1"} placeholder="Ticket, name, phone, serial, or paste ticket IDs" /></label>
          {filters.sort && <input type="hidden" name="sort" value={filters.sort} />}
          {filters.today === "1" && <input type="hidden" name="today" value="1" />}
          <label className="stack">{t("Status")}<select name="status" aria-label={t("Status")} defaultValue={filters.status ?? ""}><option value="">{t("Any status")}</option>{STATUSES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="stack">{t("State")}<select name="stateId" aria-label={t("State")} defaultValue={filters.stateId ?? ""}><option value="">{t("Any state")}</option>{states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}</select></label>
          <label className="stack">Portal / Brand<select name="portal" aria-label="Portal" defaultValue={filters.portal ?? ""}><option value="">Any portal</option>{PORTALS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="stack">{t("From")}<input name="from" aria-label={t("From")} placeholder="dd/mm/yyyy" defaultValue={filters.from ?? ""} /></label>
          <label className="stack">{t("To")}<input name="to" aria-label={t("To")} placeholder="dd/mm/yyyy" defaultValue={filters.to ?? ""} /></label>
          <button className="btn sl-search" type="submit">Search</button>
        </div>
        <nav className="view-tabs" aria-label="Quick filters">
          <Link className={filters.serialPending === "1" ? "active" : ""} href="/complaints?serialPending=1">Missing Serial</Link>
          <Link className={filters.audit === "1" ? "active" : ""} href="/complaints?audit=1">Fraud / Quality Audit</Link>
        </nav>
        <details className="filter-more" open={sp.advanced === "1" || Boolean(filters.hold || filters.callType || filters.categoryId || filters.productId || filters.natureId || filters.source || filters.engineerId || filters.stateId || filters.districtId || filters.priority || filters.nameReview || filters.archived)}>
          <summary>More filters</summary>
          <div className="filter-grid">
            <label className="stack">Archive<select name="archived" aria-label="Archived tickets" defaultValue={filters.archived ?? ""}><option value="">Hide archived</option><option value="1">Include archived</option><option value="only">Archived only</option></select></label>
            <label className="stack">Hold<select name="hold" aria-label="Hold status" defaultValue={filters.hold ?? ""}><option value="">Any hold</option><option value="1">On hold</option><option value="0">Not on hold</option></select></label>
            <label className="stack">{t("Call type")}<select name="callType" aria-label={t("Call type")} defaultValue={filters.callType ?? ""}><option value="">{t("Any call type")}</option>{CALL_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label className="stack">Category<select name="categoryId" aria-label="Category" defaultValue={filters.categoryId ?? ""}><option value="">Any category</option>{categories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label className="stack">Product<select name="productId" aria-label="Product" defaultValue={filters.productId ?? ""}><option value="">Any product</option>{products.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label className="stack">Nature<select name="natureId" aria-label="Nature of complaint" defaultValue={filters.natureId ?? ""}><option value="">Any nature</option>{issues.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label className="stack">Source<select name="source" aria-label="Complaint source" defaultValue={filters.source ?? ""}><option value="">Any source</option>{SOURCES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label className="stack">Engineer<select name="engineerId" aria-label="Engineer" defaultValue={filters.engineerId ?? ""}><option value="">Any engineer</option>{engineers.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label className="stack">City / district<select name="districtId" aria-label="City or district" defaultValue={filters.districtId ?? ""}><option value="">Any city or district</option>{districts.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label className="stack">{t("Priority")}<select name="priority" aria-label={t("Priority")} defaultValue={filters.priority ?? ""}><option value="">{t("Any priority")}</option><option>LOW</option><option>NORMAL</option><option>HIGH</option><option>URGENT</option></select></label>
            <label className="stack">{t("Name")}<select name="nameReview" aria-label={t("Name")} defaultValue={filters.nameReview ?? ""}><option value="">{t("Any name")}</option><option value="1">{t("Name needs review")}</option></select></label>
          </div>
        </details>
        <div className="filter-actions">
          {user.caps.export && <ExportFiltered />}
        </div>
      </form>
      <div className="chips">
        {views.map((view) => {
          const saved = JSON.parse(view.filters) as Record<string, string>;
          const params = new URLSearchParams(saved);
          return <span className="chip" key={view.id}><Link href={`/complaints?${params.toString()}`}>{view.name}</Link></span>;
        })}
        <SaveView />
      </div>
      {filters.status === "OPEN" && user.caps.assign && <AutoBalance />}
      <SplitReview rows={data.rows} />
      <ComplaintFeed key={search} initial={data.rows} nextCursor={data.nextCursor} search={search} engineers={engineers} problems={problems} solutions={solutions} can={user.caps} whatsapp={user.role !== "CALL_CENTRE"} />
    </div>
  );
}

