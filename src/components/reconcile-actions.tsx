"use client";

import { useState } from "react";

export function ReconcileActions({ ids, canMark }: { ids: string[]; canMark: boolean }) {
  const [message, setMessage] = useState("");
  if (!canMark || !ids.length) return null;
  return (
    <p className="filters">
      <button type="button" className="btn" onClick={async () => {
        const response = await fetch("/api/desk/portal-reconcile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids }),
        });
        const body = await response.json();
        setMessage(response.ok ? `Marked ${body.updated} portal-closed` : body.error ?? "Could not update");
        if (response.ok) window.location.reload();
      }}>Mark these portal-closed</button>
      {message && <span>{message}</span>}
    </p>
  );
}
