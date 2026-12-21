"use client";

import { useState } from "react";

export function ReferenceLoad() {
  const [message, setMessage] = useState("");
  return (
    <section className="panel stack">
      <form onSubmit={async (event) => {
        event.preventDefault();
        const response = await fetch("/api/desk/reference", { method: "POST" });
        const body = await response.json();
        setMessage(response.ok ? `Added ${body.created}` : (body.error ?? "Could not load"));
      }}>
        <button className="btn">Load reference data</button>
      </form>
      {message && <p>{message}</p>}
    </section>
  );
}