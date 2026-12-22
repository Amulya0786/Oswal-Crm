"use client";

import { useEffect, useState } from "react";
import type { ListRow } from "@/server/query";

export function SplitReview({
  rows,
  open: openProp,
  onToggle,
  hideToggle = false,
}: {
  rows: ListRow[];
  open?: boolean;
  onToggle?: () => void;
  hideToggle?: boolean;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const [index, setIndex] = useState(0);
  const [detail, setDetail] = useState<{ timeline?: { type: string; message: string }[]; portalNo?: string | null } | null>(null);
  const current = rows[index];

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowDown") { event.preventDefault(); setIndex((value) => Math.min(rows.length - 1, value + 1)); }
      if (event.key === "ArrowUp") { event.preventDefault(); setIndex((value) => Math.max(0, value - 1)); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, rows.length]);

  useEffect(() => {
    if (!open || !current) return;
    void fetch(`/api/desk/complaints/${current.id}`).then(async (response) => {
      if (response.ok) setDetail(await response.json());
    });
  }, [open, current]);

  if (!rows.length) return null;
  function toggle() {
    if (onToggle) onToggle();
    else setInternalOpen((value) => !value);
  }
  return (
    <div className={open ? "split-review-wrap open" : "split-review-wrap"}>
      {!hideToggle && <button type="button" className={`split-toggle ${open ? "on" : ""}`} onClick={toggle}>{open ? "Close split" : "Split-Screen"}</button>}
      {open && current && (
        <div className="split-review">
          <div>
            {rows.map((row, rowIndex) => (
              <button type="button" key={row.id} className={`chip ${rowIndex === index ? "on" : ""}`} onClick={() => setIndex(rowIndex)}>{row.ticketNo}</button>
            ))}
            <p className="muted">Use ↑ and ↓ to move through this page.</p>
          </div>
          <div className="panel">
            <h2 className="mono">{current.ticketNo}</h2>
            <p>{current.customerName} · {current.phone}</p>
            <p>{[current.districtName, current.stateName].filter(Boolean).join(", ")}</p>
            <p>{current.productDetails} · {current.natureText}</p>
            <p>{current.status} · {current.assignedName || "Unassigned"}</p>
            <p>Portal {current.portalNo || detail?.portalNo || "—"}</p>
            <h3>Activity timeline</h3>
            <ul>{(detail?.timeline ?? []).slice(0, 6).map((item, itemIndex) => <li key={itemIndex}><b>{item.type}</b> · {item.message}</li>)}</ul>
            <a className="btn" href={`/complaints/${current.ticketNo}`}>Open Detail</a>
          </div>
        </div>
      )}
    </div>
  );
}
