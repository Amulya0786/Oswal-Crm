"use client";

import { useState } from "react";

export function AutoBalance() {
  const [preview, setPreview] = useState<{ ticketNo: string; engineer: string; district: string }[] | null>(null);
  return (
    <section className="auto-balance-bar">
      <button type="button" className="btn line" onClick={async () => {
        const response = await fetch("/api/desk/auto-balance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preview: true }) });
        const body = await response.json();
        setPreview(body.preview ?? []);
      }}>Auto-Balance by District</button>
      {preview && (
        <div>
          <p>{preview.length} unassigned tickets will be distributed by district and current open load.</p>
          <ul>{preview.slice(0, 8).map((row) => <li key={row.ticketNo}>{row.ticketNo} → {row.engineer} · {row.district}</li>)}</ul>
          <button type="button" className="btn" onClick={async () => {
            await fetch("/api/desk/auto-balance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apply: true }) });
            window.location.reload();
          }}>Confirm assignment</button>
        </div>
      )}
    </section>
  );
}
