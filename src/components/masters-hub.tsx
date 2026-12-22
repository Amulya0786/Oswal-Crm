"use client";

import { useEffect, useState } from "react";
import { showToast } from "@/components/toast";

type Staff = {
  id: string;
  name: string;
  employeeCode: string | null;
  designation: string | null;
  phone: string | null;
  email: string | null;
  pincodes: string;
  baseTown: string | null;
  coverageStates: string;
  coverageDistricts: string;
  portals: string;
  brands: string;
  managerName: string | null;
  autoAssign: boolean;
  active: boolean;
  kind: string;
  openLoad: number;
  loginEmail: string | null;
  updatedBy: string | null;
  updatedAt: string;
  state?: { name: string } | null;
  district?: { name: string } | null;
};

export function StaffMaster({ centres = false }: { centres?: boolean }) {
  const [rows, setRows] = useState<Staff[]>([]);
  const [editing, setEditing] = useState<Partial<Staff> | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [loginNote, setLoginNote] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  async function load() {
    const response = await fetch(`/api/desk/roster?kind=${centres ? "SERVICE_CENTER" : ""}`);
    if (response.ok) {
      const body = await response.json();
      setCanWrite(Boolean(body.canWrite));
      setRows((body.rows ?? []).filter((row: Staff) => centres ? row.kind === "SERVICE_CENTER" : row.kind !== "SERVICE_CENTER"));
    }
  }
  useEffect(() => { void load(); }, [centres]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    const response = await fetch("/api/desk/roster", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id: editing?.id, kind: centres ? "SERVICE_CENTER" : "ENGINEER", autoAssign: payload.autoAssign === "on" }) });
    const body = await response.json();
    if (!response.ok) showToast(body.error ?? "Could not save");
    else { setEditing(null); await load(); }
  }

  return (
    <div>
      <div className="page-head"><div><p className="kicker">Master</p><h1>{centres ? "Service Centres / ASC" : "Field Staff & Engineers"}</h1><p className="muted">Coverage, portals, login, and live open load.</p></div></div>
      {canWrite && <div className="filter-actions">
        <a className="btn line" href="/api/desk/roster?template=1">Download 12-column template</a>
        <label className="btn line">Upload roster<input type="file" accept=".xlsx" hidden onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const data = new FormData();
          data.set("file", file);
          const response = await fetch("/api/desk/roster", { method: "POST", body: data });
          setPreview(await response.json());
        }} /></label>
        <button type="button" className="btn" onClick={() => setEditing({})}>Add</button>
      </div>}
      {preview && (
        <section className="panel">
          <h2>Import preview · {preview.valid ?? 0} ready · {preview.invalid ?? 0} with errors</h2>
          {(preview.rows ?? []).map((row: any) => <p key={row.rowNumber}>{row.rowNumber}. {row.name || "—"} · {row.employeeCode || "—"} {row.errors?.length ? <span className="pill bad">{row.errors.join("; ")}</span> : <span className="pill good">Ready</span>}</p>)}
          <button className="btn" onClick={async () => {
            const response = await fetch("/api/desk/roster", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "commit", rows: preview.rows }) });
            const body = await response.json();
            showToast(response.ok ? `Imported ${body.saved}` : body.error);
            setPreview(null);
            await load();
          }}>Commit valid rows</button>
        </section>
      )}
      {loginNote && <div className="banner">{loginNote}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Code</th><th>Role</th><th>Mobile</th><th>Base</th><th>Coverage</th><th>Portals / Brands</th><th>Open load</th><th>Login</th><th>Updated</th><th></th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}{!row.active && <span className="pill">Inactive</span>}</td>
                <td>{row.employeeCode || "—"}</td>
                <td>{row.designation || row.kind}</td>
                <td>{row.phone || "—"}</td>
                <td>{[row.pincodes, row.baseTown, row.district?.name, row.state?.name].filter(Boolean).join(" · ") || "—"}</td>
                <td>{[row.coverageStates, row.coverageDistricts].filter(Boolean).join(" · ") || "—"}</td>
                <td>{[row.portals, row.brands].filter(Boolean).join(" · ") || "—"}</td>
                <td className="num">{row.openLoad}</td>
                <td>{row.loginEmail || "No login"}</td>
                <td>{row.updatedBy || "—"}</td>
                <td>
                  {canWrite && <button className="btn line" onClick={() => setEditing(row)}>Edit</button>}
                  {canWrite && <button className="btn line" onClick={async () => {
                    const response = await fetch("/api/desk/roster", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", id: row.id }) });
                    const body = await response.json();
                    setLoginNote(body.created ? `Login ${body.email} created. Temporary password shown once: ${body.temporaryPassword}` : `Login already linked: ${body.email}`);
                  }}>Create CRM Login</button>}
                  {canWrite && <button className="btn line" onClick={async () => { await fetch("/api/desk/roster", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "deactivate", id: row.id }) }); await load(); }}>Deactivate</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <div className="master-drawer" role="dialog" aria-label="Edit staff">
          <form className="book-card" onSubmit={save}>
            <h2>{editing.id ? "Edit staff" : "Add staff"}</h2>
            <div className="book-grid">
              <label className="field span-6"><span className="field-label">Full Name *</span><input name="name" defaultValue={editing.name ?? ""} required /></label>
              <label className="field span-6"><span className="field-label">Employee Code</span><input name="employeeCode" defaultValue={editing.employeeCode ?? ""} /></label>
              <label className="field span-4"><span className="field-label">Designation</span><input name="designation" defaultValue={editing.designation ?? (centres ? "Service Centre" : "Engineer")} /></label>
              <label className="field span-4"><span className="field-label">Mobile</span><input name="phone" defaultValue={editing.phone ?? ""} /></label>
              <label className="field span-4"><span className="field-label">Email</span><input name="email" defaultValue={editing.email ?? ""} /></label>
              <label className="field span-4"><span className="field-label">Base Pincode</span><input name="pincode" defaultValue={editing.pincodes ?? ""} /></label>
              <label className="field span-4"><span className="field-label">Coverage States</span><input name="coverageStates" defaultValue={editing.coverageStates ?? ""} placeholder="Haryana, Punjab" /></label>
              <label className="field span-4"><span className="field-label">Coverage Districts</span><input name="coverageDistricts" defaultValue={editing.coverageDistricts ?? ""} placeholder="Karnal, Ambala" /></label>
              <label className="field span-4"><span className="field-label">Portals</span><input name="portals" defaultValue={editing.portals ?? ""} /></label>
              <label className="field span-4"><span className="field-label">Brands</span><input name="brands" defaultValue={editing.brands ?? ""} /></label>
              <label className="field span-4"><span className="field-label">Reporting Manager</span><input name="managerName" defaultValue={editing.managerName ?? ""} /></label>
              <label className="chip span-12"><input type="checkbox" name="autoAssign" defaultChecked={editing.autoAssign !== false} /> Available for Auto-Assign</label>
            </div>
            <div className="book-actions"><button type="button" className="btn line" onClick={() => setEditing(null)}>Cancel</button><button className="btn">Save</button></div>
          </form>
        </div>
      )}
    </div>
  );
}

export function CustomersMaster() {
  const [data, setData] = useState<any>(null);
  async function load() {
    const response = await fetch("/api/desk/masters-hub?kind=customers");
    if (response.ok) setData(await response.json());
  }
  useEffect(() => { void load(); }, []);
  if (!data) return <p>Loading customers…</p>;
  return (
    <div>
      <div className="page-head"><div><p className="kicker">Master</p><h1>Customers / Beneficiaries</h1></div></div>
      <section className="panel">
        <h2>Duplicate Mobile / Serial Finder</h2>
        {(data.duplicates?.mobiles ?? []).map((group: any[]) => <p key={group[0].phone}>{group.map((row) => `${row.name} ${row.phone}`).join(" · ")} {data.canWrite && <button className="btn line" onClick={async () => { await fetch("/api/desk/masters-hub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "merge", keepId: group[0].id, dropId: group[1].id }) }); await load(); }}>1-Click Merge</button>}</p>)}
        {(data.duplicates?.serials ?? []).map((group: any) => <p key={group.serial}>Serial {group.serial}: {group.rows.map((row: any) => row.customer.name).join(" · ")} {data.canWrite && <button className="btn line" onClick={async () => { await fetch("/api/desk/masters-hub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "merge", keepId: group.rows[0].customerId, dropId: group.rows[1].customerId }) }); await load(); }}>1-Click Merge</button>}</p>)}
        {!data.duplicates?.mobiles?.length && !data.duplicates?.serials?.length && <p className="muted">No duplicate mobiles or serials found.</p>}
      </section>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Mobile</th><th>Name</th><th>Saral / Portal</th><th>District</th><th>State</th><th>Serials</th><th>Total</th><th>Open</th></tr></thead>
          <tbody>{data.rows.map((row: any) => <tr key={row.id}><td>{row.phone}</td><td><a href={`/customers/${row.id}`}>{row.name}</a></td><td>{row.saralId || "—"}</td><td>{row.district}</td><td>{row.state}</td><td>{row.serials || "—"}</td><td>{row.total}</td><td>{row.open}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

export function IssuesMaster() {
  const [data, setData] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  async function load() { const response = await fetch("/api/desk/masters-hub?kind=issues"); if (response.ok) setData(await response.json()); }
  useEffect(() => { void load(); }, []);
  if (!data) return <p>Loading fault categories…</p>;
  return (
    <div>
      <div className="page-head"><div><p className="kicker">Master</p><h1>Fault Categories & Resolution Codes</h1></div>{data.canWrite && <button className="btn" onClick={() => setEditing({})}>Add</button>}</div>
      <div className="table-wrap"><table><thead><tr><th>Fault</th><th>Resolutions</th><th>Site video</th><th>Insurance docs</th><th>Updated</th><th></th></tr></thead>
        <tbody>{data.issues.map((row: any) => <tr key={row.id}><td>{row.name}</td><td>{row.resolutionCodes || "Any"}</td><td>{row.requiresVideo ? "Required" : "No"}</td><td>{row.requiresInsuranceDocs ? "Required" : "No"}</td><td>{row.updatedBy || "—"}</td><td>{data.canWrite && <button className="btn line" onClick={() => setEditing(row)}>Edit</button>}</td></tr>)}</tbody>
      </table></div>
      {editing && (
        <div className="master-drawer"><form className="book-card" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await fetch("/api/desk/masters-hub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "issue", id: editing.id, name: form.get("name"), resolutionCodes: form.get("resolutionCodes"), requiresVideo: form.get("requiresVideo") === "on", requiresInsuranceDocs: form.get("requiresInsuranceDocs") === "on" }) });
          setEditing(null); await load();
        }}>
          <h2>Fault category</h2>
          <label className="field"><span className="field-label">Name</span><input name="name" defaultValue={editing.name ?? ""} required /></label>
          <label className="field"><span className="field-label">Resolution codes</span><input name="resolutionCodes" defaultValue={editing.resolutionCodes ?? ""} placeholder="Comma-separated resolution codes" /></label>
          <label className="chip"><input type="checkbox" name="requiresVideo" defaultChecked={editing.requiresVideo} /> Requires Site Video</label>
          <label className="chip"><input type="checkbox" name="requiresInsuranceDocs" defaultChecked={editing.requiresInsuranceDocs} /> Requires Insurance Docs</label>
          <div className="book-actions"><button type="button" className="btn line" onClick={() => setEditing(null)}>Cancel</button><button className="btn">Save</button></div>
        </form></div>
      )}
    </div>
  );
}

export function PortalsMaster() {
  const [rows, setRows] = useState<any[]>([]);
  const [canWrite, setCanWrite] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  async function load() { const response = await fetch("/api/desk/masters-hub?kind=portals"); if (response.ok) { const body = await response.json(); setRows(body.rows ?? []); setCanWrite(Boolean(body.canWrite)); } }
  useEffect(() => { void load(); }, []);
  return (
    <div>
      <div className="page-head"><div><p className="kicker">Master</p><h1>Govt Portals & SLA Rules</h1></div>{canWrite && <button className="btn" onClick={() => setEditing({})}>Add</button>}</div>
      <div className="table-wrap"><table><thead><tr><th>Portal</th><th>State</th><th>SLA hours</th><th>₹ / day</th><th>Video</th><th>JCR</th><th>Updated</th><th></th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}><td>{row.portal}</td><td>{row.stateName || "All"}</td><td>{row.slaHours}</td><td>{row.penaltyPerDay}</td><td>{row.requiresVideo ? "Yes" : "No"}</td><td>{row.requiresJcr ? "Yes" : "No"}</td><td>{row.updatedBy || "—"}</td><td>{canWrite && <button className="btn line" onClick={() => setEditing(row)}>Edit</button>}</td></tr>)}</tbody>
      </table></div>
      {editing && (
        <div className="master-drawer"><form className="book-card" onSubmit={async (event) => {
          event.preventDefault();
          const form = Object.fromEntries(new FormData(event.currentTarget).entries());
          await fetch("/api/desk/masters-hub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "portal", id: editing.id, ...form, requiresVideo: form.requiresVideo === "on", requiresJcr: form.requiresJcr === "on" }) });
          setEditing(null); await load();
        }}>
          <h2>Portal SLA</h2>
          <label className="field"><span className="field-label">Portal</span><input name="portal" defaultValue={editing.portal ?? "MSEDCL"} /></label>
          <label className="field"><span className="field-label">State</span><input name="stateName" defaultValue={editing.stateName ?? ""} /></label>
          <label className="field"><span className="field-label">SLA hours</span><input name="slaHours" type="number" defaultValue={editing.slaHours ?? 168} /></label>
          <label className="field"><span className="field-label">Penalty ₹ / day</span><input name="penaltyPerDay" type="number" defaultValue={editing.penaltyPerDay ?? 100} /></label>
          <label className="chip"><input type="checkbox" name="requiresVideo" defaultChecked={editing.requiresVideo !== false} /> Requires site video</label>
          <label className="chip"><input type="checkbox" name="requiresJcr" defaultChecked={editing.requiresJcr !== false} /> Requires signed JCR</label>
          <div className="book-actions"><button type="button" className="btn line" onClick={() => setEditing(null)}>Cancel</button><button className="btn">Save</button></div>
        </form></div>
      )}
    </div>
  );
}

export function ProductsMaster() {
  const [data, setData] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  async function load() { const response = await fetch("/api/desk/masters-hub?kind=products"); if (response.ok) setData(await response.json()); }
  useEffect(() => { void load(); }, []);
  if (!data) return <p>Loading products…</p>;
  return (
    <div>
      <div className="page-head"><div><p className="kicker">Master</p><h1>Products & Pump Models</h1></div>{data.canWrite && <button className="btn" onClick={() => setEditing({})}>Add</button>}</div>
      <div className="table-wrap"><table><thead><tr><th>Brand / company</th><th>Category</th><th>Model / SKU</th><th>HP</th><th>Head</th><th>Warranty</th><th>Updated</th><th></th></tr></thead>
        <tbody>{data.rows.map((row: any) => <tr key={row.id}><td>{row.company?.shortName}</td><td>{row.category?.name || "—"}</td><td>{row.name} · {row.sku}</td><td>{row.hp?.label || "—"}</td><td>{row.pumpHead?.label || "—"}</td><td>{row.warrantyMonths ? `${row.warrantyMonths} months` : "—"}</td><td>{row.updatedBy || "—"}</td><td>{data.canWrite && <button className="btn line" onClick={() => setEditing(row)}>Edit</button>}</td></tr>)}</tbody>
      </table></div>
      {editing && (
        <div className="master-drawer"><form className="book-card" onSubmit={async (event) => {
          event.preventDefault();
          const form = Object.fromEntries(new FormData(event.currentTarget).entries());
          await fetch("/api/desk/masters-hub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "product", id: editing.id, ...form }) });
          setEditing(null); await load();
        }}>
          <h2>Product</h2>
          <label className="field"><span className="field-label">Model</span><input name="name" defaultValue={editing.name ?? ""} required /></label>
          <label className="field"><span className="field-label">SKU</span><input name="sku" defaultValue={editing.sku ?? ""} required /></label>
          <label className="field"><span className="field-label">Category</span><select name="categoryId" defaultValue={editing.categoryId ?? ""}><option value="">—</option>{data.categories.map((row: any) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label className="field"><span className="field-label">HP / Capacity</span><input name="hpLabel" defaultValue={editing.hp?.label ?? ""} /></label>
          <label className="field"><span className="field-label">Head Range</span><input name="headLabel" defaultValue={editing.pumpHead?.label ?? ""} /></label>
          <label className="field"><span className="field-label">Default Warranty (months)</span><input name="warrantyMonths" type="number" defaultValue={editing.warrantyMonths ?? 24} /></label>
          <label className="field"><span className="field-label">Brand</span><input name="brandName" defaultValue="Oswal" /></label>
          <div className="book-actions"><button type="button" className="btn line" onClick={() => setEditing(null)}>Cancel</button><button className="btn">Save</button></div>
        </form></div>
      )}
    </div>
  );
}
