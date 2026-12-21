"use client";

import Link from "next/link";
import { useState } from "react";
import { SaveView } from "@/components/complaint-tools";
import { SplitReview } from "@/components/split-review";
import { CALL_TYPES, SOURCES, STATUSES } from "@/lib/labels";
import { PORTALS } from "@/lib/portal";
import type { ComplaintFilters } from "@/lib/types";
import type { ListRow } from "@/server/query";

type Named = { id: string; name: string };
type View = { id: string; name: string; filters: string };

export function ComplaintToolbar({
  search,
  filters,
  states,
  districts,
  engineers,
  categories,
  products,
  issues,
  views,
  rows,
  canExport,
  advanced,
}: {
  search: string;
  filters: ComplaintFilters;
  states: Named[];
  districts: Named[];
  engineers: Named[];
  categories: Named[];
  products: Named[];
  issues: Named[];
  views: View[];
  rows: ListRow[];
  canExport: boolean;
  advanced: boolean;
}) {
  const [split, setSplit] = useState(false);
  const extraOpen = advanced || Boolean(filters.hold || filters.callType || filters.categoryId || filters.productId || filters.natureId || filters.source || filters.engineerId || filters.districtId || filters.priority || filters.nameReview || filters.archived || filters.status || filters.from || filters.to || filters.serialPending || filters.audit);
  return (
    <div className="desk-toolbar-block">
      <form className="desk-toolbar" action="/complaints" id="complaint-filters">
        {filters.reassigned === "1" && <input type="hidden" name="reassigned" value="1" />}
        {filters.penalty === "1" && <input type="hidden" name="penalty" value="1" />}
        {filters.video === "pending" && <input type="hidden" name="video" value="pending" />}
        {filters.insuranceOld === "1" && <input type="hidden" name="insuranceOld" value="1" />}
        {filters.today === "1" && <input type="hidden" name="today" value="1" />}
        {filters.statusGroup && <input type="hidden" name="statusGroup" value={filters.statusGroup} />}
        {filters.serialPending === "1" && <input type="hidden" name="serialPending" value="1" />}
        {filters.audit === "1" && <input type="hidden" name="audit" value="1" />}
        <input type="hidden" name="dateOn" value={filters.dateOn ?? "book"} />
        <input className="desk-search" name="q" aria-label="Search or paste ticket IDs" defaultValue={filters.q ?? ""} placeholder="Search / paste ticket IDs" />
        <select name="stateId" aria-label="State" defaultValue={filters.stateId ?? ""} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
          <option value="">State ▾</option>
          {states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}
        </select>
        <select name="portal" aria-label="Portal" defaultValue={filters.portal ?? ""} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
          <option value="">Portal ▾</option>
          {PORTALS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <select name="sort" aria-label="Sort" defaultValue={filters.sort ?? ""} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
          <option value="">Sort ▾</option>
          <option value="penalty">Highest ₹ Penalty First</option>
          <option value="oldest">Oldest First</option>
          <option value="stale">Stale &gt;5d</option>
          <option value="newest">Newest First</option>
        </select>
        <details className="filters-views" open={extraOpen}>
          <summary>Filters &amp; Views ▾</summary>
          <div className="filters-pop">
            <label>Status<select name="status" aria-label="Status" defaultValue={filters.status ?? ""}><option value="">Any status</option>{STATUSES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label>From<input name="from" aria-label="From" placeholder="dd/mm/yyyy" defaultValue={filters.from ?? ""} /></label>
            <label>To<input name="to" aria-label="To" placeholder="dd/mm/yyyy" defaultValue={filters.to ?? ""} /></label>
            <div className="filters-pop-links">
              <Link className={filters.serialPending === "1" ? "active" : ""} href="/complaints?serialPending=1">Missing Serial</Link>
              <Link className={filters.audit === "1" ? "active" : ""} href="/complaints?audit=1">Fraud / Quality Audit</Link>
            </div>
            <label>Archive<select name="archived" aria-label="Archived tickets" defaultValue={filters.archived ?? ""}><option value="">Hide archived</option><option value="1">Include archived</option><option value="only">Archived only</option></select></label>
            <label>Hold<select name="hold" aria-label="Hold status" defaultValue={filters.hold ?? ""}><option value="">Any hold</option><option value="1">On hold</option><option value="0">Not on hold</option></select></label>
            <label>Call type<select name="callType" aria-label="Call type" defaultValue={filters.callType ?? ""}><option value="">Any call type</option>{CALL_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label>Category<select name="categoryId" aria-label="Category" defaultValue={filters.categoryId ?? ""}><option value="">Any category</option>{categories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label>Product<select name="productId" aria-label="Product" defaultValue={filters.productId ?? ""}><option value="">Any product</option>{products.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label>Nature<select name="natureId" aria-label="Nature of complaint" defaultValue={filters.natureId ?? ""}><option value="">Any nature</option>{issues.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label>Source<select name="source" aria-label="Complaint source" defaultValue={filters.source ?? ""}><option value="">Any source</option>{SOURCES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label>Engineer<select name="engineerId" aria-label="Engineer" defaultValue={filters.engineerId ?? ""}><option value="">Any engineer</option>{engineers.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label>District<select name="districtId" aria-label="City or district" defaultValue={filters.districtId ?? ""}><option value="">Any city or district</option>{districts.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label>Priority<select name="priority" aria-label="Priority" defaultValue={filters.priority ?? ""}><option value="">Any priority</option><option>LOW</option><option>NORMAL</option><option>HIGH</option><option>URGENT</option></select></label>
            <label>Name<select name="nameReview" aria-label="Name" defaultValue={filters.nameReview ?? ""}><option value="">Any name</option><option value="1">Name needs review</option></select></label>
            <div className="saved-views">
              <b>Saved views</b>
              {views.map((view) => {
                const saved = JSON.parse(view.filters) as Record<string, string>;
                const params = new URLSearchParams(saved);
                return <Link key={view.id} href={`/complaints?${params.toString()}`}>{view.name}</Link>;
              })}
              {!views.length && <span className="muted">No saved views yet.</span>}
            </div>
            <SaveView />
            <button className="btn" type="submit">Apply filters</button>
          </div>
        </details>
        <button type="button" className={`split-toggle ${split ? "on" : ""}`} onClick={() => setSplit((value) => !value)}>{split ? "Close split" : "Split-Screen"}</button>
        {canExport && <a className="btn" href={`/api/desk/complaints-xlsx?${search}`}>Export Excel</a>}
        <button className="btn line" type="submit">Search</button>
      </form>
      <SplitReview rows={rows} open={split} hideToggle />
    </div>
  );
}
