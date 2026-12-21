"use client";

import { useEffect, useState } from "react";
import type { ListRow } from "@/server/query";

export function SplitReview({ rows }: { rows: ListRow[] }) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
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

  if (!rows.length) return null;
  return (
    <section className="panel">
      <button type="button" className="btn line" onClick={() => setOpen((value) => !value)}>{open ? "Close split review" : "Split-Screen Review"}</button>
      {open && current && (
        <div className="split-review">
          <div>
            {rows.map((row, rowIndex) => (
              <button type="button" key={row.id} className={`chip ${rowIndex === index ? "on" : ""}`} onClick={() => setIndex(rowIndex)}>{row.ticketNo}</button>
            ))}
            <p className="muted">Use ↑ and ↓ to move through this page.</p>
          </div>
          <iframe title={`Review ${current.ticketNo}`} src={`/complaints/${current.ticketNo}`} />
        </div>
      )}
    </section>
  );
}
