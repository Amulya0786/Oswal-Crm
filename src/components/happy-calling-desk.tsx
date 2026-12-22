"use client";

import { useEffect, useState } from "react";
import { showToast } from "@/components/toast";
import { formatDay } from "@/lib/time";
import { portalLabel } from "@/lib/portal";

type Row = {
  id: string;
  ticketNo: string;
  customerName: string;
  phone: string;
  portal: string | null;
  closedAt: string | null;
  assignedName: string | null;
  natureText: string | null;
  happyAttempts: number;
  fraud: boolean;
};

export function HappyCallingDesk() {
  const [data, setData] = useState<{ rows: Row[]; summary: Record<string, number> } | null>(null);
  const [open, setOpen] = useState<Row | null>(null);
  const [pumpRunning, setPumpRunning] = useState<boolean | null>(null);
  const [visited, setVisited] = useState<boolean | null>(null);
  const [extraMoney, setExtraMoney] = useState<boolean | null>(null);
  const [satisfaction, setSatisfaction] = useState<"HAPPY" | "AVERAGE" | "UNHAPPY" | "">("");
  const [remark, setRemark] = useState("");
  const [flags, setFlags] = useState<string[]>([]);

  async function load() {
    const response = await fetch("/api/desk/happy-calling");
    if (response.ok) setData(await response.json());
  }
  useEffect(() => { void load(); }, []);

  function start(row: Row) {
    setOpen(row);
    setPumpRunning(null);
    setVisited(null);
    setExtraMoney(null);
    setSatisfaction("");
    setRemark("");
    setFlags([]);
  }

  async function post(body: object) {
    const response = await fetch("/api/desk/happy-calling", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json();
    if (!response.ok) showToast(payload.error ?? "Could not save");
    return { ok: response.ok, payload };
  }

  const redFlag = pumpRunning === false || visited === false || extraMoney === true;
  const reason = [pumpRunning === false ? "Pump not running" : "", visited === false ? "Never Visited" : "", extraMoney === true ? "Money Demanded" : ""].filter(Boolean).join(" · ");

  if (!data) return <p>Loading Happy Calling…</p>;
  return (
    <div>
      <div className="page-head"><div><p className="kicker">Call centre</p><h1>Happy Calling</h1><p className="muted">Every closed complaint waits here until the farmer is verified.</p></div></div>
      <div className="summary-strip">
        <span>Pending Calls <b>{data.summary.pending ?? 0}</b></span>
        <span>Verified Happy <b>{data.summary.verified ?? 0}</b></span>
        <span>Reopened <b>{data.summary.reopened ?? 0}</b></span>
        <span>Integrity Alerts <b>{data.summary.alerts ?? 0}</b></span>
        <span>Unreachable <b>{data.summary.unreachable ?? 0}</b></span>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Ticket</th><th>Farmer</th><th>Portal</th><th>Closed</th><th>Technician</th><th>Attempts</th><th></th></tr></thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.id}>
                <td><a className="mono" href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</a>{row.fraud && <span className="pill bad">Fraud flag</span>}</td>
                <td>{row.customerName}<div>{row.phone}</div></td>
                <td>{portalLabel(row.portal)}</td>
                <td>{row.closedAt ? formatDay(row.closedAt) : "—"}</td>
                <td>{row.assignedName || "Unassigned"}</td>
                <td className="num">{row.happyAttempts}</td>
                <td><button className="btn" onClick={() => start(row)}>Verify</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="master-drawer" role="dialog" aria-label="Happy Calling verification">
          <section className="book-card">
            <h2>{open.ticketNo}</h2>
            <p>{open.customerName} · {open.natureText || "Issue not recorded"}</p>
            <div className="happy-taps">
              <p>Is the pump running properly?</p>
              <button type="button" className={`btn ${pumpRunning === true ? "" : "line"}`} onClick={() => setPumpRunning(true)}>Yes</button>
              <button type="button" className={`btn ${pumpRunning === false ? "" : "line"}`} onClick={() => setPumpRunning(false)}>No</button>
              <p>Did the technician actually visit the site?</p>
              <button type="button" className={`btn ${visited === true ? "" : "line"}`} onClick={() => setVisited(true)}>Yes</button>
              <button type="button" className={`btn ${visited === false ? "" : "line"}`} onClick={() => setVisited(false)}>No</button>
              <p>Did anyone ask for extra money?</p>
              <button type="button" className={`btn ${extraMoney === false ? "" : "line"}`} onClick={() => setExtraMoney(false)}>No</button>
              <button type="button" className={`btn ${extraMoney === true ? "" : "line"}`} onClick={() => setExtraMoney(true)}>Yes</button>
              <p>Farmer Satisfaction</p>
              <button type="button" className={`btn ${satisfaction === "HAPPY" ? "" : "line"}`} onClick={() => setSatisfaction("HAPPY")}>Happy</button>
              <button type="button" className={`btn ${satisfaction === "AVERAGE" ? "" : "line"}`} onClick={() => setSatisfaction("AVERAGE")}>Average</button>
              <button type="button" className={`btn ${satisfaction === "UNHAPPY" ? "" : "line"}`} onClick={() => setSatisfaction("UNHAPPY")}>Unhappy</button>
            </div>
            <label className="field"><span className="field-label">Remark</span><input value={remark} onChange={(event) => setRemark(event.target.value)} /></label>
            <div className="happy-taps">
              <button type="button" className="btn line" onClick={async () => { await post({ action: "attempt", id: open.id, reason: "NO_ANSWER" }); await load(); }}>No Answer</button>
              <button type="button" className="btn line" onClick={async () => { await post({ action: "attempt", id: open.id, reason: "SWITCHED_OFF" }); await load(); }}>Switched Off</button>
              <button type="button" className="btn line" onClick={async () => { await post({ action: "attempt", id: open.id, reason: "CALL_BACK" }); await load(); }}>Call Back Later</button>
            </div>
            {(redFlag || flags.length > 0) && (
              <div className="banner bad">
                <p>{reason || flags.join(" · ")}</p>
                <button type="button" className="btn" onClick={async () => { const result = await post({ action: "reopen", id: open.id, reason: reason || flags.join(" · ") }); if (result.ok) { showToast(`Reopened ${open.ticketNo} into Unassigned`); setOpen(null); await load(); } }}>Reopen Complaint</button>
                <button type="button" className="btn line" onClick={async () => { const result = await post({ action: "alert", id: open.id, reason: reason || flags.join(" · ") }); if (result.ok) { showToast(`Integrity alert raised for ${open.ticketNo}`); await load(); } }}>Raise Integrity / Fraud Alert</button>
              </div>
            )}
            <div className="book-actions">
              <button type="button" className="btn line" onClick={() => setOpen(null)}>Close</button>
              <button type="button" className="btn" disabled={pumpRunning == null || visited == null || extraMoney == null || !satisfaction} onClick={async () => {
                const result = await post({ action: "verify", id: open.id, pumpRunning, technicianVisited: visited, extraMoney, satisfaction, remark });
                if (!result.ok) return;
                if (result.payload.flags?.length) setFlags(result.payload.flags);
                else { showToast(`Verified ${open.ticketNo}`); setOpen(null); await load(); }
              }}>Save verification</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
