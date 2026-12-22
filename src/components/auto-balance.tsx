"use client";

import { useState } from "react";

type PlanGroup = { district: string; engineer: string; openCount: number; tickets: string[] };

export function AutoBalance() {
  const [groups, setGroups] = useState<PlanGroup[] | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="auto-balance-inline">
      <button type="button" className="btn line desk-action" onClick={async () => {
        const response = await fetch("/api/desk/auto-balance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preview: true }) });
        const body = await response.json();
        setGroups(body.groups ?? []);
      }}>Auto-Balance by District</button>
      {groups && (
        <div className="balance-modal" role="dialog" aria-label="Auto-balance preview">
          <div className="balance-card">
            <h2>Auto-Balance preview</h2>
            <p>District, technician, current open count, and the complaints this plan will add.</p>
            <ul>
              {groups.map((group) => (
                <li key={`${group.district}-${group.engineer}`}>
                  <b>{group.district}</b> → {group.engineer} · {group.openCount} open · {group.tickets.length} new
                  <div className="muted">{group.tickets.join(", ")}</div>
                </li>
              ))}
              {!groups.length && <li>No unassigned complaints to balance.</li>}
            </ul>
            <div className="complaints-actions">
              <button type="button" className="btn line" onClick={() => setGroups(null)}>Cancel</button>
              <button type="button" className="btn" disabled={busy || !groups.some((group) => group.tickets.length)} onClick={async () => {
                setBusy(true);
                await fetch("/api/desk/auto-balance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apply: true }) });
                window.location.reload();
              }}>Confirm &amp; Assign</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
