"use client";

import { useState } from "react";

export function ClickToCall({ phone, complaintId, compact = false }: { phone: string; complaintId?: string; compact?: boolean }) {
  const [hint, setHint] = useState("");
  return (
    <span className="row-actions">
      <button type="button" className={compact ? "btn-icon" : "btn line"} aria-label="Call" title="Call" onClick={async () => {
        const response = await fetch("/api/desk/click-to-call", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, complaintId }) });
        const body = await response.json();
        if (body.href) window.location.href = body.href;
        setHint(body.hint ?? (body.mode === "provider" ? `Calling via ${body.provider}` : body.error ?? ""));
      }}>{compact ? "📞" : "📞 Call"}</button>
      {hint && <span className="muted">{hint}</span>}
    </span>
  );
}
