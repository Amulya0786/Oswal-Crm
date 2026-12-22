import { getScope } from "@/server/auth";
import { prisma } from "@/server/db";
import { canonicalDistrictName, districtCoverageKey } from "@/lib/india-post-places";
import { EngineerBoardActions } from "@/components/engineer-board-actions";

export const metadata = { title: "Team and coverage" };

export default async function EngineersPage() {
  const { user, scope } = await getScope();
  if (!user) return null;
  const stateFilter = user.role === "STATE_HEAD" ? { stateId: { in: user.stateIds.length ? user.stateIds : ["none"] } } : {};
  const engineers = await prisma.engineer.findMany({
    where: { mergedIntoId: null, active: true, ...stateFilter, ...(scope === "all" || user.role === "ADMIN" ? {} : { companyId: scope }) },
    include: { state: true, district: true, login: { select: { email: true, active: true } } },
    orderBy: { name: "asc" },
  });
  const loads = await prisma.complaint.groupBy({
    by: ["engineerId"],
    where: { engineerId: { in: engineers.map((row) => row.id) }, status: { in: ["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"] } },
    _count: { _all: true },
  });
  const loadMap = new Map(loads.map((row) => [row.engineerId, row._count._all]));
  const openByDistrict = await prisma.complaint.groupBy({
    by: ["districtId", "districtName", "stateName"],
    where: { status: { in: ["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"] }, archived: false, ...stateFilter, ...(scope === "all" ? {} : { companyId: scope }) },
    _count: { _all: true },
  });
  const covered = new Set(engineers.map((row) => districtCoverageKey(row.state?.name, row.district?.name)).filter(Boolean));
  const gapMap = new Map<string, { key: string; label: string; count: number }>();
  for (const row of openByDistrict) {
    const key = districtCoverageKey(row.stateName, row.districtName);
    if (!key || covered.has(key) || row._count._all <= 0) continue;
    const current = gapMap.get(key);
    if (current) current.count += row._count._all;
    else gapMap.set(key, { key, label: canonicalDistrictName(row.stateName, row.districtName) || row.districtName || "District", count: row._count._all });
  }
  const gaps = [...gapMap.values()];
  const missingLogin = engineers.filter((row) => !row.login).map((row) => row.id);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Team &amp; Coverage</h1>
          <p className="muted">State, district, open load, CRM login, and signature status.</p>
        </div>
        {user.caps.masterWrite && <EngineerBoardActions engineerIds={missingLogin} />}
      </div>
      {gaps.length > 0 && (
        <section className="panel">
          <h2>District coverage gaps</h2>
          {gaps.map((row) => (
            <p key={row.key}>{row.label} · {row.count} open · 0 engineers</p>
          ))}
        </section>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Engineer</th><th>State</th><th>District</th><th>Open load</th><th>CRM login</th><th>Signature</th></tr></thead>
          <tbody>
            {engineers.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{row.state?.name ?? "—"}</td>
                <td>{canonicalDistrictName(row.state?.name, row.district?.name) || row.district?.name || "—"}</td>
                <td className="num">{loadMap.get(row.id) ?? 0}</td>
                <td>{row.login?.active ? "Active login" : "No login"}</td>
                <td>{row.signaturePath ? "On file" : <EngineerBoardActions engineerIds={[]} signatureFor={row.id} signatureName={row.name} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
