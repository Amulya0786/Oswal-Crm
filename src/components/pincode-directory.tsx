"use client";

import { useState } from "react";

export function PincodeDirectory() {
  const [code, setCode] = useState("132001");
  const [result, setResult] = useState("");
  return (
    <section className="panel">
      <h2>India Post Pincode Directory</h2>
      <p className="muted">Read-only lookup. State, district, taluka, and post office come from the bundled India Post index, with a live fallback when a code is missing.</p>
      <form className="filters" onSubmit={async (event) => {
        event.preventDefault();
        const response = await fetch(`/api/desk/pincode?code=${encodeURIComponent(code)}`);
        const body = await response.json();
        setResult(response.ok ? `${body.code}: ${body.state} / ${body.district} / ${body.taluka} · ${(body.offices ?? []).slice(0, 3).join(", ")}` : body.error);
      }}>
        <label className="stack">Pincode<input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" maxLength={6} /></label>
        <button className="btn">Look up</button>
      </form>
      {result && <p>{result}</p>}
    </section>
  );
}
