"use client";

import { useState } from "react";
import type { PortalRule } from "@/lib/portal-penalty";

export function PenaltyRuleForm({ rules }: { rules: PortalRule[] }) {
  const [message, setMessage] = useState("");
  return (
    <form className="book-card" style={{ marginBottom: 12 }} onSubmit={async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const response = await fetch("/api/desk/portal-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal: form.get("portal"),
          stateName: form.get("stateName"),
          slaDays: Number(form.get("slaDays")),
          graceDays: Number(form.get("graceDays")),
          approachDays: Number(form.get("approachDays")),
          penaltyPerDay: Number(form.get("penaltyPerDay")),
        }),
      });
      const body = await response.json();
      setMessage(response.ok ? "Rule saved" : body.error ?? "Could not save");
      if (response.ok) window.location.reload();
    }}>
      <header className="book-card-head"><span>₹</span><div><h2>Portal SLA and penalty rules</h2><p>Admin can change the grace period, SLA days, and the daily rupee penalty.</p></div></header>
      <div className="filter-grid">
        <label className="stack">Portal
          <select name="portal" defaultValue={rules[0]?.portal ?? "MSEDCL"}>
            {["MSEDCL", "HAREDA", "MEDA", "PM_KUSUM", "KREDL"].map((portal) => <option key={portal}>{portal}</option>)}
          </select>
        </label>
        <label className="stack">State <input name="stateName" placeholder="Blank for every state" /></label>
        <label className="stack">SLA days <input name="slaDays" type="number" min={1} defaultValue={7} /></label>
        <label className="stack">Grace days <input name="graceDays" type="number" min={0} defaultValue={2} /></label>
        <label className="stack">Approach days <input name="approachDays" type="number" min={0} defaultValue={2} /></label>
        <label className="stack">₹ per day <input name="penaltyPerDay" type="number" min={0} defaultValue={100} /></label>
        <button className="btn">Save rule</button>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Portal</th><th>State</th><th>SLA days</th><th>Grace</th><th>Approach</th><th>₹ / day</th></tr></thead>
          <tbody>
            {rules.map((rule) => (
              <tr key={`${rule.portal}-${rule.stateName}`}><td>{rule.portal}</td><td>{rule.stateName || "All states"}</td><td>{rule.slaDays}</td><td>{rule.graceDays}</td><td>{rule.approachDays}</td><td>{rule.penaltyPerDay}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {message && <p>{message}</p>}
    </form>
  );
}
