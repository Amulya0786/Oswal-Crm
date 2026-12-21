"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ListRow } from "@/server/query";
import { labelOf, CALL_TYPES, STATUSES, statusClass } from "@/lib/labels";
import { portalLabel } from "@/lib/portal";
import { NameReviewChip } from "@/components/name-review";
import { formatDay } from "@/lib/time";
import { ClickToCall } from "@/components/click-to-call";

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

type Engineer = { id: string; name: string };
type Named = { id: string; name: string };

export function SaveView() {
  return (
    <form className="filters" onSubmit={async (event) => {
      event.preventDefault();
      const name = new FormData(event.currentTarget).get("name");
      const filters = Object.fromEntries(new URLSearchParams(window.location.search).entries());
      await fetch("/api/desk/views", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, filters }) });
      window.location.reload();
    }}>
      <label className="stack">View name<input name="name" aria-label="View name" placeholder="Save this view" /></label>
      <button className="btn line" type="submit">Save</button>
    </form>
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
  const [dense, setDense] = useState(true);
  useEffect(() => {
    const saved = window.localStorage.getItem("oswal-density");
    if (saved === "comfortable") setDense(false);
  }, []);
  const all = useMemo(() => rows.map((row) => row.id), [rows]);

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
      {picked.length > 0 && (
        <div className="filters">
          <span>{picked.length} selected</span>
          {can.assign && (
            <select defaultValue="" onChange={(event) => event.target.value && bulk({ action: "assign", engineerId: event.target.value })}>
              <option value="">Reassign…</option>
              {engineers.map((engineer) => <option key={engineer.id} value={engineer.id}>{engineer.name}</option>)}
            </select>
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
      <div className="table-toolbar">
        <button type="button" className="btn line" onClick={() => setDense((value) => { const next = !value; window.localStorage.setItem("oswal-density", next ? "compact" : "comfortable"); return next; })}>{dense ? "Comfortable rows" : "Compact rows"}</button>
      </div>
      <div className={`table-wrap ${dense ? "table-dense" : ""}`}>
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
              <tr><td colSpan={13}><div className="empty-inline"><b>The register is empty</b><span>Book the first call, or clear the filters. Nothing is hidden.</span></div></td></tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} title={row.natureText ?? ""}>
                <td><input type="checkbox" checked={picked.includes(row.id)} onChange={(event) => setPicked(event.target.checked ? [...picked, row.id] : picked.filter((id) => id !== row.id))} /></td>
                <td><a className="mono" href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</a><div><span className="pill info">{portalLabel(row.portal)}</span></div><div className="muted">{row.portalNo || row.saralId || "—"}</div></td>
                <td><NameReviewChip name={row.customerName} /> {row.customerName}<div>{row.phone}</div><div className="muted">{[row.districtName, row.stateName].filter(Boolean).join(", ")}</div></td>
                <td><div>{row.brandName || "—"}</div><div className="muted">{row.natureText || "—"}</div>{(row.callType === "INSURANCE" || row.callType === "INSTALLATION") && <span className="pill">{labelOf(CALL_TYPES, row.callType)}</span>}</td>
                <td className="num">{formatDay(row.bookDate)}<div>{row.penaltyRupees ? <span className="pill penalty">{row.ageDays}d · ₹{row.penaltyRupees}</span> : row.slaBreached ? <span className="pill bad">{row.ageDays}d · overdue</span> : row.slaRisk ? <span className="pill warn">{row.ageDays}d · due soon</span> : <span className="pill good">{row.ageDays}d · On Track</span>}</div></td>
                <td><span className={statusClass(row.status)}>{labelOf(STATUSES, row.status)}</span>{blockerPill(row)}{row.auditFlag ? <span className="pill bad">Risk / Audit</span> : null}{portalWarning(row) && <span className="pill warn">Portal sync</span>}</td>
                <td><div>{row.assignedName || "Unassigned"}</div><div className={row.stale ? "pill bad" : "muted"}>{row.stale ? "No update >5d" : row.updatedAt ? formatDay(row.updatedAt) : "—"}</div></td>
                <td>
                  <a className="btn line" href={`/complaints/${row.ticketNo}`}>Open Detail</a>
                  <ClickToCall phone={row.phone} complaintId={row.id} />
                  {whatsapp && <a className="btn line" href={`https://wa.me/91${row.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Oswal complaint ${row.ticketNo}`)}`}>WhatsApp</a>}
                  <details>
                    <summary>Update</summary>
                    <div className="stack">
                      {can.assign && ["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"].includes(row.status) && (
                        <span className="filters">
                          <select id={`assign-${row.id}`} defaultValue="" aria-label={`Engineer for ${row.ticketNo}`}><option value="">Assign…</option>{engineers.map((engineer) => <option key={engineer.id} value={engineer.id}>{engineer.name}</option>)}</select>
                          <button type="button" className="btn" onClick={() => {
                            const chosen = (document.getElementById(`assign-${row.id}`) as HTMLSelectElement | null)?.value;
                            if (chosen) void act(row.id, { action: "assign", engineerId: chosen });
                          }}>Assign</button>
                        </span>
                      )}
                      {can.hold && <button className="btn line" onClick={() => act(row.id, { action: "hold", holdReason: "Customer not available" })}>Hold</button>}
                      {can.close && <button className="btn line" onClick={() => act(row.id, { action: "close", problemId: problems[0]?.id, solutionId: solutions[0]?.id })}>Close with first problem</button>}
                      {can.happy && row.status === "CLOSED" && <button className="btn line" onClick={() => act(row.id, { action: "happy", rating: 5 })}>Happy call 5</button>}
                      {can.cancel && <button className="btn line" onClick={() => act(row.id, { action: "cancel", cancelReason: "Cancelled from the list" })}>Cancel</button>}
                    </div>
                  </details>
                </td>
              </tr>
            ))}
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
