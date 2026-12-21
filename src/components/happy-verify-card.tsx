"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { showToast } from "@/components/toast";

export function HappyVerifyCard({
  complaintId,
  status,
  happyStatus,
  happyAttempts,
  pumpRunning,
  visited,
  extraMoney,
  satisfaction,
  remarks,
  integrityReason,
  canHappy,
}: {
  complaintId: string;
  status: string;
  happyStatus: string;
  happyAttempts: number;
  pumpRunning: boolean | null;
  visited: boolean | null;
  extraMoney: boolean | null;
  satisfaction: string | null;
  remarks: string | null;
  integrityReason: string | null;
  canHappy: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const closed = status === "CLOSED" || status === "CLOSED_UNVERIFIED" || status === "HAPPY_CALLING";
  const verified = happyStatus === "VERIFIED" || status === "HAPPY_CALLING";

  async function post(action: string, extra: Record<string, string> = {}) {
    setBusy(action);
    const response = await fetch("/api/desk/happy-calling", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: complaintId, action, ...extra }) });
    const body = await response.json();
    setBusy("");
    if (!response.ok) {
      showToast(body.error ?? "Could not update Happy Calling");
      return;
    }
    router.refresh();
  }

  return (
    <section className="panel detail-card">
      <h2>Happy Calling Verification</h2>
      <p>
        <span className={`pill ${verified ? "good" : integrityReason ? "bad" : "warn"}`}>{verified ? "Verified" : happyStatus === "REOPENED" ? "Reopened" : "Pending"}</span>
        {" "}
        <span className="muted">{happyAttempts} attempt{happyAttempts === 1 ? "" : "s"}</span>
      </p>
      {verified && (
        <ul className="happy-answers">
          <li>Pump running: {pumpRunning == null ? "—" : pumpRunning ? "Yes" : "No"}</li>
          <li>Technician visited: {visited == null ? "—" : visited ? "Yes" : "No"}</li>
          <li>Extra money: {extraMoney == null ? "—" : extraMoney ? "Yes" : "No"}</li>
          <li>Satisfaction: {satisfaction || "—"}</li>
          {remarks && <li>{remarks}</li>}
        </ul>
      )}
      {integrityReason && <p className="banner bad">Integrity alert: {integrityReason}</p>}
      {!closed && <p className="muted">Happy Calling opens after this ticket is closed.</p>}
      {closed && !verified && canHappy && (
        <div className="row-pills">
          <a className="btn" href="/happy-calling">Verify Now</a>
          <button type="button" className="btn line" disabled={Boolean(busy)} onClick={() => void post("reopen", { reason: "Reopened from ticket detail" })}>Reopen</button>
          <button type="button" className="btn line" disabled={Boolean(busy)} onClick={() => void post("alert", { reason: "Integrity alert from ticket detail" })}>Integrity Alert</button>
        </div>
      )}
    </section>
  );
}
