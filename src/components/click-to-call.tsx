"use client";

import { useState } from "react";

export function ClickToCall({ phone, complaintId }: { phone: string; complaintId?: string }) {
  const [hint, setHint] = useState("");
  return (
    <span className="row-actions">
      <button type="button" className="btn line" onClick={async () => {
        const response = await fetch("/api/desk/click-to-call", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, complaintId }) });
        const body = await response.json();
        if (body.href) window.location.href = body.href;
        setHint(body.hint ?? (body.mode === "provider" ? `Calling via ${body.provider}` : body.error ?? ""));
      }}>Click to Call</button>
      {hint && <span className="muted">{hint}</span>}
    </span>
  );
}
