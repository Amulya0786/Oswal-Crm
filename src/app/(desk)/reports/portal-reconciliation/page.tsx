import Link from "next/link";
import { getScope } from "@/server/auth";
import { loadReconciliation } from "@/server/portal-monitor";
import { PORTALS, portalLabel } from "@/lib/portal";
import { ReconcileActions } from "@/components/reconcile-actions";

export const metadata = { title: "Portal Reconciliation" };

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, scope } = await getScope();
  if (!user) return null;
  const sp = await searchParams;
  const portal = typeof sp.portal === "string" ? sp.portal : "";
  const rows = await loadReconciliation(user, scope, portal || undefined);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Portal Reconciliation</h1>
          <p className="muted">Closed in the desk, still open on the portal. Portal Closure Pending / Mismatch.</p>
        </div>
      </div>
      <form className="filters sl-filter-card">
        <label className="stack">Portal
          <select name="portal" defaultValue={portal}>
            <option value="">All portals</option>
            {PORTALS.filter((item) => item.id !== "NONE").map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <button className="btn sl-search">Search</button>
      </form>
      <ReconcileActions ids={rows.map((row) => row.id)} canMark={user.caps.close || user.caps.note} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Comp. No</th><th>Portal</th><th>Internal status</th><th>Portal status</th><th>State</th><th>Flag</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td><Link className="mono" href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</Link></td>
                <td>{portalLabel(row.portal)}{row.portalNo ? ` · ${row.portalNo}` : ""}</td>
                <td>{row.status}</td>
                <td>{row.portalStatus || "Open"}</td>
                <td>{row.stateName ?? "—"}</td>
                <td>Portal Closure Pending / Mismatch</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No portal mismatches in this view.</p>}
    </div>
  );
}
