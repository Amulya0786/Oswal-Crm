"use client";

import { useState } from "react";

export function EngineerBoardActions({ engineerIds, signatureFor, signatureName }: { engineerIds: string[]; signatureFor?: string; signatureName?: string }) {
  const [message, setMessage] = useState("");
  if (signatureFor) {
    return (
      <form className="filters" onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set("engineerId", signatureFor);
        const response = await fetch("/api/desk/engineers/signature", { method: "POST", body: data });
        setMessage(response.ok ? "Saved" : "Could not save");
      }}>
        <label className="stack">Upload<input name="file" type="file" accept="image/*" aria-label={`Signature for ${signatureName ?? "engineer"}`} required /></label>
        <button className="btn line">Upload</button>
        {message && <span>{message}</span>}
      </form>
    );
  }
  return (
    <div>
      <button type="button" className="btn" disabled={!engineerIds.length} onClick={async () => {
        let created = 0;
        for (const id of engineerIds) {
          const response = await fetch("/api/desk/roster", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", id }) });
          if (response.ok) created += 1;
        }
        setMessage(`Created or confirmed ${created} logins`);
        window.location.reload();
      }}>Bulk Create CRM Login</button>
      {message && <p>{message}</p>}
    </div>
  );
}
