"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { BrandLogo, EmptyState } from "@/components/chrome";
import { SiteCapture } from "@/components/site-capture";
import { SyncStatus } from "@/components/sync-status";
import { FIELD_COPY, type FieldLang } from "@/lib/i18n";
import { cacheVisits, enqueueUpdate, queuedUpdates, readCachedVisits, syncQueue } from "@/lib/field-offline";

type Visit = { id: string; ticketNo: string; customerName: string; phone: string; address: string | null; districtName: string | null; pincode: string | null; status: string; productDetails: string | null; serialPending: boolean; lat: number | null; lng: number | null };

export default function FieldPage() {
  const [lang, setLang] = useState<FieldLang>("en");
  const [visits, setVisits] = useState<Visit[]>([]);
  const [earnings, setEarnings] = useState<{ visits: number; rate: number; amount: number } | null>(null);
  const [message, setMessage] = useState("");
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const copy = FIELD_COPY[lang];

  async function refreshQueue() {
    setQueued((await queuedUpdates()).length);
  }

  async function flush() {
    if (!navigator.onLine) return;
    setSyncing(true);
    await syncQueue();
    await refreshQueue();
    setSyncing(false);
  }

  useEffect(() => {
    const saved = window.localStorage.getItem("oswal-lang");
    if (saved === "hi" || saved === "en") setLang(saved);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => null);
    setOnline(navigator.onLine);
    const on = () => { setOnline(true); void flush().then(() => refresh()); };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    void refresh();
    void refreshQueue();
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  async function refresh() {
    try {
      const [today, pay] = await Promise.all([fetch("/api/field/today"), fetch("/api/field/earnings")]);
      if (today.ok) {
        const next = (await today.json()).visits ?? [];
        setVisits(next);
        await cacheVisits(next);
      }
      if (pay.ok) setEarnings(await pay.json());
    } catch {
      setVisits(await readCachedVisits<Visit>());
      setMessage("Showing visits saved on this phone.");
    }
  }

  async function send(path: string, body: object) {
    if (!navigator.onLine) {
      await enqueueUpdate(path, body);
      await refreshQueue();
      setMessage("Saved on this phone until the network returns.");
      return;
    }
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not save");
      setMessage(payload.devCode && process.env.NEXT_PUBLIC_SHOW_DEV_OTP === "1" ? `OTP ${payload.devCode}` : "Saved");
      await refresh();
    } catch (error) {
      await enqueueUpdate(path, body);
      await refreshQueue();
      setMessage(error instanceof Error ? `${error.message} Saved on this phone until the network returns.` : "Saved offline");
    }
  }

  function locate(kind: "START" | "ARRIVE", id: string) {
    if (!navigator.geolocation) return void send("/api/field/checkin", { complaintId: id, kind });
    navigator.geolocation.getCurrentPosition(
      (pos) => void send("/api/field/checkin", { complaintId: id, kind, lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => void send("/api/field/checkin", { complaintId: id, kind }),
    );
  }

  function draw(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const box = canvas.getBoundingClientRect();
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(event.clientX - box.left, event.clientY - box.top, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const active = visits[0];

  return (
    <main className="field-app">
      <header className="field-bar">
        <BrandLogo />
        <strong>Oswal</strong>
        <button className="btn line" onClick={() => {
          const next = lang === "en" ? "hi" : "en";
          setLang(next);
          window.localStorage.setItem("oswal-lang", next);
        }}>{copy.lang}</button>
      </header>
      <SyncStatus online={online} queued={queued} syncing={syncing} />
      <h1>{copy.title}</h1>
      {message && <div className="banner">{message}</div>}
      {!visits.length && <EmptyState title={copy.empty} body={lang === "hi" ? "विज़िट में दिशा, GPS चेक-इन, सीरियल या नेमप्लेट, फोटो, स्पेयर, हस्ताक्षर और ग्राहक OTP शामिल हैं।" : "A visit includes directions, GPS check-in, serial scan or nameplate photo, before and after photos, the problem and solution, spares, a signature, and the customer OTP."} />}
      {visits.map((visit) => (
        <article key={visit.id} className="panel stack">
          <b className="mono">{visit.ticketNo}</b>
          <span>{visit.customerName} · {visit.phone}</span>
          <span className="muted">{visit.districtName} · {visit.pincode}</span>
          <span>{visit.productDetails}{visit.serialPending ? " · Serial pending" : ""}</span>
          <a className="btn line" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([visit.address, visit.districtName, visit.pincode].filter(Boolean).join(", "))}`}>{lang === "hi" ? "दिशा" : "Directions"}</a>
          <div className="filters">
            <button className="btn" onClick={() => void send("/api/field/respond", { complaintId: visit.id, decision: "accept" })}>{lang === "hi" ? "स्वीकार" : "Accept"}</button>
            <button className="btn line" onClick={() => locate("START", visit.id)}>{copy.start}</button>
            <button className="btn" onClick={() => locate("ARRIVE", visit.id)}>{copy.arrive}</button>
          </div>
          <label className="stack">Visit note
            <input aria-label={`Note for ${visit.ticketNo}`} onBlur={(event) => { if (event.target.value.trim()) void send("/api/field/note", { complaintId: visit.id, note: event.target.value.trim() }); }} />
          </label>
          <label className="stack">JCR details
            <input aria-label={`JCR for ${visit.ticketNo}`} onBlur={(event) => { if (event.target.value.trim()) void send("/api/field/jcr", { complaintId: visit.id, jcr: event.target.value.trim() }); }} />
          </label>
          <SiteCapture complaintId={visit.id} ticketNo={visit.ticketNo} place={[visit.districtName, visit.pincode].filter(Boolean).join(" · ")} uploadPath="/api/field/media" />
        </article>
      ))}
      <section className="panel stack">
        <h2>{lang === "hi" ? "बंद करने के प्रमाण" : "Closing proof"}</h2>
        <p>{lang === "hi" ? "फोटो, हस्ताक्षर या OTP, और GPS" : "Photo, signature or OTP, and GPS"}</p>
        <canvas ref={canvasRef} aria-label="Signature" width={320} height={90} onPointerDown={draw} onPointerMove={(event) => { if (event.buttons) draw(event); }} style={{ width: "100%", background: "#fff", borderRadius: 12, border: "1px solid #d5e4db" }} />
        {active && <button className="btn line" onClick={() => {
          const signature = canvasRef.current?.toDataURL("image/png");
          if (signature) void send("/api/field/note", { complaintId: active.id, note: "Farmer signature captured" });
        }}>Save signature</button>}
      </section>
      <section className="panel">
        <h2>{copy.earnings}</h2>
        <p>{copy.visits}: <b>{earnings?.visits ?? 0}</b></p>
        <p className="muted">{earnings?.rate ? `₹${earnings.amount}` : "Visit rate is not configured."}</p>
      </section>
    </main>
  );
}
