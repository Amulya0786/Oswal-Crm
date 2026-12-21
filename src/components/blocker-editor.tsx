"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { showToast } from "@/components/toast";

const BLOCKERS = ["Waiting Spares", "Waiting Video", "Insurance Docs", "Site Access", "Farmer Unavailable"];

export function BlockerEditor({ complaintId, status, holdReason, canHold }: { complaintId: string; status: string; holdReason: string | null; canHold: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(holdReason || BLOCKERS[0]);
  const label = holdReason || (status === "PENDING" || status === "PENDING_CLOSURE" ? "Pending" : "None");
  return (
    <div className="blocker-edit">
      <span className={`pill ${holdReason ? "warn" : "info"}`}>{label}</span>
      {canHold && (
        <form className="blocker-form" onSubmit={async (event) => {
          event.preventDefault();
          const response = await fetch(`/api/desk/complaints/${complaintId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "hold", holdReason: value }) });
          const body = await response.json();
          if (!response.ok) showToast(body.error ?? "Could not update the blocker");
          else router.refresh();
        }}>
          <select aria-label="Pending blocker" value={value} onChange={(event) => setValue(event.target.value)}>
            {BLOCKERS.map((item) => <option key={item}>{item}</option>)}
          </select>
          <button className="btn line" type="submit">Save blocker</button>
        </form>
      )}
    </div>
  );
}
