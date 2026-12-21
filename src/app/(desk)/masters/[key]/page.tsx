"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { showToast } from "@/components/toast";

export default function MasterDetailPage() {
  const params = useParams<{ key: string }>();
  const [data, setData] = useState<any>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<any>(null);
  const [error, setError] = useState("");

  async function load(cursor?: string) {
    try {
      const response = await fetch(`/api/desk/masters/${params.key}?q=${encodeURIComponent(q)}&cursor=${encodeURIComponent(cursor ?? "")}`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = response.status === 404 ? "Not found" : (body.error ?? "Could not load this list");
        setError(message);
        showToast(message);
      } else setData((current: any) => cursor && current ? { ...body, rows: [...current.rows, ...body.rows], total: current.total } : body);
    } catch {
      setError("Could not load this list");
      showToast("Could not load this list");
    }
  }
  useEffect(() => { void load(); }, [params.key]);
  useEffect(() => {
    const node = document.getElementById("master-more");
    if (!node || !data?.nextCursor) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void load(data.nextCursor);
    }, { rootMargin: "200px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [data?.nextCursor, params.key, q]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    const response = await fetch(`/api/desk/masters/${params.key}`, {
      method: editing?.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing?.id ? { ...payload, id: editing.id } : payload),
    });
    const body = await response.json();
    if (!response.ok) setError(body.error);
    else { setEditing(null); setError(""); await load(); }
  }

  if (!data) return <div>{error ? <div className="banner bad">{error}</div> : <p>Loading {params.key}…</p>}</div>;
  return (
    <div>
      <div className="page-head"><div><p className="kicker">Master</p><h1>{data.title}</h1><p>{data.total} records</p></div></div>
      {error && <div className="banner bad">{error}</div>}
      <form className="filter-panel" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <div className="filter-grid">
          <label className="stack">Search<input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search" /></label>
        </div>
        <div className="filter-actions">
          <button className="btn sl-search">Search</button>
          {data.canWrite && <button type="button" className="btn line" onClick={() => setEditing({})}>Add</button>}
        </div>
      </form>
      {editing && (
        <form className="book-card" onSubmit={save}>
          <header className="book-card-head"><span>+</span><div><h2>{editing.id ? "Edit record" : "Add record"}</h2><p>{data.title}</p></div></header>
          <div className="book-grid">
            {data.fields.map((field: any) => (
              <label key={field.key} className="field span-4"><span className="field-label">{field.label}{field.required ? <span className="req"> *</span> : null}</span>
                {field.type === "select" ? (
                  <select name={field.key} defaultValue={editing.raw?.[field.key] ?? ""} onChange={(event) => {
                    if (field.key !== "stateId" && field.key !== "districtId") return;
                    const form = event.currentTarget.form;
                    const pin = form?.elements.namedItem("pincode") as HTMLInputElement | null;
                    if (pin?.value) {
                      pin.value = "";
                      pin.placeholder = field.key === "stateId" ? "Pincode cleared because State changed" : "Pincode cleared because District changed";
                    }
                  }}>
                    <option value="">—</option>
                    {(data.options[field.optionsKey] ?? []).map((option: { value: string; label: string }) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                ) : <input name={field.key} defaultValue={editing.raw?.[field.key] ?? ""} required={field.required} onBlur={async (event) => {
                  if (field.key !== "pincode" && field.key !== "pincodes") return;
                  const code = event.target.value.replace(/\D/g, "").slice(0, 6);
                  if (!/^[1-9]\d{5}$/.test(code)) return;
                  const response = await fetch(`/api/desk/pincode?code=${code}`);
                  const hit = await response.json();
                  if (!response.ok) return;
                  const form = event.currentTarget.form;
                  const state = form?.elements.namedItem("stateId") as HTMLSelectElement | null;
                  const district = form?.elements.namedItem("districtId") as HTMLSelectElement | null;
                  if (state && ![...state.options].some((option) => option.value === hit.stateId)) state.add(new Option(hit.state, hit.stateId));
                  if (district && ![...district.options].some((option) => option.value === hit.districtId)) district.add(new Option(hit.district, hit.districtId));
                  if (state) state.value = hit.stateId;
                  if (district) district.value = hit.districtId;
                }} />}
              </label>
            ))}
          </div>
          <div className="book-actions">
            <button type="button" className="btn line" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn">Save</button>
          </div>
        </form>
      )}
      {!data.rows.length && <section className="panel empty-inline"><b>No {data.title.toLowerCase()} yet</b><span>Add the first record when you are ready.</span></section>}
      {!!data.rows.length && <div className="table-wrap">
        <table>
          <thead><tr>{data.columns.map((column: string) => <th key={column}>{column}</th>)}<th></th></tr></thead>
          <tbody>
            {data.rows.map((row: any) => (
              <tr key={row.id}>
                {data.columns.map((column: string) => <td key={column} data-label={column}>{row.cells[column]}</td>)}
                <td>{data.canWrite && <button className="btn line" onClick={() => setEditing(row)}>Edit</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      <div id="master-more" />
    </div>
  );
}
