"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ListRow } from "@/server/query";
import { labelOf, CALL_TYPES, STATUSES, statusClass } from "@/lib/labels";
import { portalLabel } from "@/lib/portal";
import { NameReviewChip } from "@/components/name-review";
import { formatDay } from "@/lib/time";
import { ClickToCall } from "@/components/click-to-call";
import { TechnicianPicker } from "@/components/technician-picker";
import { canonicalDistrictName } from "@/lib/india-post-places";
import type { TechnicianOption } from "@/lib/technician-picker";

function blockerPill(row: ListRow) {
  if (row.status !== "PENDING" && row.status !== "PENDING_CLOSURE") return null;
  const reason = (row.holdReason ?? "").toLowerCase();
  const label = reason.includes("spare") ? "Waiting Spares" : reason.includes("video") ? "Waiting Video" : reason.includes("insurance") || reason.includes("doc") ? "Insurance Docs" : reason.includes("access") ? "Site Access" : "Farmer Unavailable";
  return <span className="pill warn">{label}</span>;
}

function portalWarning(row: ListRow) {
  const closed = row.status === "CLOSED" || row.status === "HAPPY_CALLING";
  const portalOpen = Boolean(row.portal && row.portal !== "NONE" && !(row.portalStatus ?? "").toLowerCase().includes("close"));
  return closed && portalOpen;
}

type Engineer = TechnicianOption;
type Named = { id: string; name: string };

export function SaveView() {
  return (
    <div className="save-view">
      <input name="viewName" aria-label="View name" placeholder="Save this view" />
      <button className="btn line" type="button" onClick={async (event) => {
        const input = event.currentTarget.parentElement?.querySelector("input");
        const name = input?.value.trim();
        if (!name) return;
        const filters = Object.fromEntries(new URLSearchParams(window.location.search).entries());
        await fetch("/api/desk/views", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, filters }) });
        window.location.reload();
      }}>Save this view</button>
    </div>
  );
}

export function ComplaintTable({
  rows,
  engineers,
  problems,
  solutions,
  can,
  whatsapp = true,
}: {
  rows: ListRow[];
  engineers: Engineer[];
  problems: Named[];
  solutions: Named[];
  can: { assign: boolean; hold: boolean; close: boolean; happy: boolean; cancel: boolean };
  whatsapp?: boolean;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [assignFor, setAssignFor] = useState("");
  const [groupByDistrict, setGroupByDistrict] = useState(false);
  const all = useMemo(() => rows.map((row) => row.id), [rows]);
  const groups = useMemo(() => {
    const map = new Map<string, ListRow[]>();
    for (const row of rows) {
      const district = canonicalDistrictName(row.stateName, row.districtName) || row.districtName || "District not set";
      const list = map.get(district) ?? [];
      list.push(row);
      map.set(district, list);
    }
    return [...map.entries()].sort(([left], [right]) => left.localeCompare(right));
  }, [rows]);
  const selectedStates = [...new Set(rows.filter((row) => picked.includes(row.id)).map((row) => row.stateId).filter(Boolean))];
  const bulkEngineers = engineers.filter((engineer) => !selectedStates.length || selectedStates.includes(engineer.stateId));

  async function act(id: string, body: object) {
    const response = await fetch(`/api/desk/complaints/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json();
    if (!response.ok) setMessage(payload.error ?? "Could not update");
    else router.refresh();
  }

  async function bulk(body: object) {
    const response = await fetch("/api/desk/complaints/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: picked, ...body }) });
    const payload = await response.json();
    setMessage(response.ok ? `Updated ${payload.updated}` : payload.error);
    setPicked([]);
    router.refresh();
  }

  async function exportSelected() {
    const params = new URLSearchParams(window.location.search);
    const filters = Object.fromEntries(params.entries());
    const response = await fetch("/api/desk/exports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filters }) });
    if (response.ok) window.location.href = "/exports";
  }

  return (
    <div>
      {message && <div className="banner">{message}</div>}
      <div className="complaints-actions">
        <button type="button" className={`btn line ${groupByDistrict ? "on" : ""}`} onClick={() => setGroupByDistrict((value) => !value)}>
          {groupByDistrict ? "Show flat list" : "Group by District"}
        </button>
      </div>
      {picked.length > 0 && (
        <div className="bulk-bar">
          <span>{picked.length} selected</span>
          {can.assign && (
            <TechnicianPicker
              engineers={bulkEngineers}
              complaint={{ stateId: selectedStates.length === 1 ? selectedStates[0] : null, stateIds: selectedStates.filter((id): id is string => Boolean(id)) }}
              onPick={(engineerId) => bulk({ action: "assign", engineerId })}
            />
          )}
          {can.hold && <button className="btn line" onClick={() => bulk({ action: "hold", reason: "Waiting Spares" })}>Bulk Update Status</button>}
          {whatsapp && <button className="btn line" onClick={async () => {
            const response = await fetch("/api/desk/chase", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: picked }) });
            const body = await response.json();
            setMessage(response.ok ? `Chase nudge logged for ${body.messages?.length ?? 0} engineers` : body.error);
            const link = body.messages?.[0]?.wa;
            if (link) window.open(link, "_blank");
          }}>Chase Engineer</button>}
          <button className="btn line" onClick={() => exportSelected()}>Export Selected</button>
        </div>
      )}
      <div className="table-wrap table-dense">
        <table className="complaint-grid complaint-seven">
          <thead>
            <tr>
              <th></th>
              <th>Ticket &amp; Portal</th>
              <th>Beneficiary &amp; Location</th>
              <th>Product &amp; Fault</th>
              <th>Ageing &amp; Penalty</th>
              <th>Status &amp; Blocker</th>
              <th>Assigned &amp; Activity</th>
              <th>Quick Actions</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length && (
              <tr><td colSpan={8}><div className="empty-inline"><b>The register is empty</b><span>Book the first call, or clear the filters. Nothing is hidden.</span></div></td></tr>
            )}
            {(groupByDistrict ? groups.flatMap(([district, districtRows]) => [{ district, count: districtRows.length, ids: districtRows.map((row) => row.id) }, ...districtRows]) : rows).map((row) => {
              if ("district" in row) {
                return (
                  <tr key={`district-${row.district}`} className="district-group-row">
                    <td colSpan={8}>
                      <label>
                        <input
                          type="checkbox"
                          checked={row.ids.every((id) => picked.includes(id))}
                          onChange={(event) => setPicked(event.target.checked ? [...new Set([...picked, ...row.ids])] : picked.filter((id) => !row.ids.includes(id)))}
                        />
                        Select all in District
                      </label>
                      <b>{row.district}</b> · {row.count} open
                    </td>
                  </tr>
                );
              }
              return (
              <tr key={row.id} title={row.natureText ?? ""} className="complaint-row" onClick={(event) => {
                const target = event.target as HTMLElement;
                if (target.closest("a,button,input,select,details,summary,label")) return;
                window.location.href = `/complaints/${row.ticketNo}`;
              }}>
                <td><input type="checkbox" aria-label={`Select ${row.ticketNo}`} checked={picked.includes(row.id)} onChange={(event) => setPicked(event.target.checked ? [...picked, row.id] : picked.filter((id) => id !== row.id))} /></td>
                <td><div className="cell-stack"><a className="mono" href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</a><span><span className="pill info">{portalLabel(row.portal)}</span> <span className="muted">{row.portalNo || row.saralId || "—"}</span></span></div></td>
                <td><div className="cell-stack"><span><NameReviewChip name={row.customerName} /> {row.customerName} · {row.phone}</span><span className="muted">{[row.districtName, row.stateName].filter(Boolean).join(", ")}</span></div></td>
                <td><div className="cell-stack"><span>{row.brandName || "—"}{(row.callType === "INSURANCE" || row.callType === "INSTALLATION") ? ` · ${labelOf(CALL_TYPES, row.callType)}` : ""}</span><span className="muted">{row.natureText || "—"}</span></div></td>
                <td className="num"><div className="cell-stack"><span>{formatDay(row.bookDate)}</span>{row.penaltyRupees ? <span className="pill penalty">{row.ageDays}d · ₹{row.penaltyRupees}</span> : row.slaBreached ? <span className="pill bad">{row.ageDays}d · overdue</span> : row.slaRisk ? <span className="pill warn">{row.ageDays}d · due soon</span> : <span className="pill good">{row.ageDays}d · On Track</span>}</div></td>
                <td><span className={statusClass(row.status)}>{labelOf(STATUSES, row.status)}</span> {blockerPill(row)} {row.auditFlag ? <span className="pill bad">Risk / Audit</span> : null} {portalWarning(row) ? <span className="pill warn">Portal sync</span> : null}</td>
                <td><div className="cell-stack"><span>{row.assignedName || "Unassigned"}</span><span className={row.stale ? "pill bad" : "muted"}>{row.stale ? "No update >5d" : row.updatedAt ? formatDay(row.updatedAt) : "—"}</span></div></td>
                <td>
                  <div className="row-pills">
                    {can.assign && ["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"].includes(row.status) && (
                      assignFor === row.id ? (
                        <TechnicianPicker
                          engineers={engineers}
                          complaint={{ stateId: row.stateId, districtId: row.districtId, districtName: row.districtName, stateName: row.stateName }}
                          onPick={(engineerId) => { void act(row.id, { action: "assign", engineerId }); setAssignFor(""); }}
                        />
                      ) : <button type="button" className="btn-pill" onClick={() => setAssignFor(row.id)}>Assign</button>
                    )}
                    <ClickToCall phone={row.phone} complaintId={row.id} compact />
                    {whatsapp && <a className="btn-icon" title="WhatsApp" aria-label="WhatsApp" href={`https://wa.me/91${row.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Oswal complaint ${row.ticketNo}`)}`}>💬</a>}
                    <details className="row-more">
                      <summary aria-label={`More actions for ${row.ticketNo}`}>⋯</summary>
                      <div className="row-more-menu">
                        <a href={`/complaints/${row.ticketNo}`}>Open Detail</a>
                        {can.hold && <button type="button" onClick={() => act(row.id, { action: "hold", holdReason: "Customer not available" })}>Update Status</button>}
                        {whatsapp && <button type="button" onClick={async () => {
                          const response = await fetch("/api/desk/chase", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [row.id] }) });
                          const body = await response.json();
                          setMessage(response.ok ? "Chase nudge logged" : body.error);
                          const link = body.messages?.[0]?.wa;
                          if (link) window.open(link, "_blank");
                        }}>Chase Engineer</button>}
                        {can.close && <button type="button" onClick={() => act(row.id, { action: "close", problemId: problems[0]?.id, solutionId: solutions[0]?.id })}>Close with first problem</button>}
                        {can.happy && row.status === "CLOSED" && <button type="button" onClick={() => act(row.id, { action: "happy", rating: 5 })}>Happy call 5</button>}
                        {can.cancel && <button type="button" onClick={() => act(row.id, { action: "cancel", cancelReason: "Cancelled from the list" })}>Cancel</button>}
                      </div>
                    </details>
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 0 && <button className="btn line" onClick={() => setPicked(picked.length === all.length ? [] : all)}>Select this page</button>}
    </div>
  );

}

export function ComplaintFeed({
  initial,
  nextCursor,
  search,
  engineers,
  problems,
  solutions,
  can,
  whatsapp = true,
}: {
  initial: ListRow[];
  nextCursor: string | null;
  search: string;
  engineers: Engineer[];
  problems: Named[];
  solutions: Named[];
  can: { assign: boolean; hold: boolean; close: boolean; happy: boolean; cancel: boolean };
  whatsapp?: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [cursor, setCursor] = useState(nextCursor);
  const lock = useRef(false);
  useEffect(() => {
    const node = document.getElementById("complaint-more");
    if (!node) return;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry?.isIntersecting || !cursor || lock.current) return;
      lock.current = true;
      const response = await fetch(`/api/desk/complaints?${search}&cursor=${encodeURIComponent(cursor)}`);
      if (response.ok) {
        const body = await response.json();
        setRows((current) => [...current, ...(body.rows ?? [])]);
        setCursor(body.nextCursor ?? null);
      }
      lock.current = false;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, search]);
  return (
    <>
      <ComplaintTable rows={rows} engineers={engineers} problems={problems} solutions={solutions} can={can} whatsapp={whatsapp} />
      <div id="complaint-more" />
    </>
  );
}
