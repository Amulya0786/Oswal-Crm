"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { BrandLogo, EmptyState } from "@/components/chrome";
import { SiteCapture } from "@/components/site-capture";
import { SyncStatus } from "@/components/sync-status";
import { FIELD_COPY, type FieldLang } from "@/lib/i18n";
import { cacheVisits, enqueueUpdate, queuedUpdates, readCachedVisits, syncQueue } from "@/lib/field-offline";
import { groupVisitsByDistrict, mapsDirectionsUrl, nativeMapsUrl, type FieldVisit } from "@/lib/field-visits";

type Tab = "open" | "hold" | "done";
type HistoryRow = { ticketNo: string; status: string; bookDate: string; natureText: string | null; districtName: string | null };

export default function FieldPage() {
  const [lang, setLang] = useState<FieldLang>("en");
  const [tab, setTab] = useState<Tab>("open");
  const [visits, setVisits] = useState<FieldVisit[]>([]);
  const [selected, setSelected] = useState<FieldVisit | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState("");
  const [alert, setAlert] = useState("");
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [problem, setProblem] = useState("");
  const [solution, setSolution] = useState("");
  const [spare, setSpare] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const copy = FIELD_COPY[lang];
  const groups = groupVisitsByDistrict(visits);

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
    const on = () => { setOnline(true); void flush().then(() => refresh(tab)); };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    void refresh("open");
    void refreshQueue();
    void registerPush();
    const retry = window.setInterval(() => { if (navigator.onLine) void flush(); }, 30000);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.clearInterval(retry);
    };
  }, []);

  async function registerPush() {
    const cap = (window as unknown as { Capacitor?: { Plugins?: { PushNotifications?: { requestPermissions: () => Promise<{ receive: string }>; register: () => Promise<void> } } } }).Capacitor;
    const push = cap?.Plugins?.PushNotifications;
    if (!push) return;
    const permission = await push.requestPermissions().catch(() => null);
    if (permission?.receive === "granted") await push.register().catch(() => null);
  }

  async function refresh(nextTab: Tab) {
    try {
      const response = await fetch(`/api/field/visits?tab=${nextTab}`);
      if (!response.ok) throw new Error("Could not load visits");
      const next = ((await response.json()).visits ?? []) as FieldVisit[];
      const previous = await readCachedVisits<FieldVisit>();
      const known = new Set(previous.map((row) => row.id));
      const fresh = next.filter((row) => !known.has(row.id));
      if (previous.length && fresh.length) setAlert(`${fresh.length} newly assigned visit${fresh.length === 1 ? "" : "s"}`);
      const breached = next.filter((row) => row.slaDueAt && new Date(row.slaDueAt).getTime() < Date.now());
      if (breached.length) setAlert((current) => current || `${breached.length} visit${breached.length === 1 ? "" : "s"} past SLA`);
      setVisits(next);
      await cacheVisits(next);
    } catch {
      setVisits(await readCachedVisits<FieldVisit>());
      setMessage("Showing visits saved on this phone.");
    }
  }

  async function openVisit(visit: FieldVisit) {
    setSelected(visit);
    setHistory([]);
    try {
      const response = await fetch(`/api/field/visit/${visit.id}`);
      if (!response.ok) return;
      const body = await response.json();
      setSelected(body.visit ?? visit);
      setHistory(body.history ?? []);
    } catch {
      setMessage("Customer history will load when the network returns.");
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
      const key = crypto.randomUUID();
      let lastError = "Could not save";
      for (let attempt = 1; attempt <= 3; attempt++) {
        setMessage(attempt === 1 ? "Saving…" : `Retrying upload (${attempt} of 3)…`);
        try {
          const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify(body) });
          const payload = await response.json().catch(() => ({}));
          if (response.ok) {
            setMessage("Saved");
            await refresh(tab);
            return;
          }
          lastError = payload.error || "Could not save";
          if (response.status < 500) throw new Error(lastError);
        } catch (error) {
          lastError = error instanceof Error ? error.message : "Could not save";
          const retryable = /fetch|network|reset|load failed|could not save/i.test(lastError) || lastError === "Could not save";
          if (!retryable || attempt === 3) throw new Error(lastError);
        }
        await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** (attempt - 1)));
      }
      throw new Error(lastError);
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

  function changeTab(next: Tab) {
    setTab(next);
    setSelected(null);
    void refresh(next);
  }

  const platform = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent) ? "android" : typeof navigator !== "undefined" && /iphone|ipad/i.test(navigator.userAgent) ? "ios" : "web";

  return (
    <main className="field-app">
      <header className="field-bar">
        <BrandLogo />
        <strong>Oswal Field</strong>
        <button className="btn line" onClick={() => {
          const next = lang === "en" ? "hi" : "en";
          setLang(next);
          window.localStorage.setItem("oswal-lang", next);
        }}>{copy.lang}</button>
      </header>
      <SyncStatus online={online} queued={queued} syncing={syncing} />
      {alert && <div className="banner" role="status">{alert}</div>}
      <nav className="field-tabs" aria-label="Field visits">
        <button type="button" className={tab === "open" ? "on" : ""} onClick={() => changeTab("open")}>My Visits</button>
        <button type="button" className={tab === "hold" ? "on" : ""} onClick={() => changeTab("hold")}>On Hold</button>
        <button type="button" className={tab === "done" ? "on" : ""} onClick={() => changeTab("done")}>Completed</button>
      </nav>
      <h1>{tab === "open" ? "My Visits" : tab === "hold" ? "On Hold" : "Completed"}</h1>
      {message && <div className="banner">{message}</div>}
      {!visits.length && <EmptyState title={copy.empty} body="Assigned visits are grouped by district. Open a visit to call, get directions, capture site proof, and close the job." />}
      {groups.map((group) => (
        <section key={group.district} className="field-district">
          <button type="button" className="field-district-head" onClick={() => setCollapsed((current) => ({ ...current, [group.district]: !current[group.district] }))}>
            <b>{group.district}</b>
            <span className="pill info">{group.openCount} open</span>
            {group.slaBreaches > 0 && <span className="pill bad">{group.slaBreaches} SLA</span>}
          </button>
          {!collapsed[group.district] && group.visits.map((visit) => (
            <article key={visit.id} className="panel stack">
              <button type="button" className="field-visit-open" onClick={() => void openVisit(visit)}>
                <b className="mono">{visit.ticketNo}</b>
                <span>{visit.customerName}</span>
                <span className="muted">{visit.areaName || visit.districtName} · {visit.status}</span>
              </button>
              <div className="filters">
                <a className="btn" href={`tel:${visit.phone}`}>Call customer</a>
                <a className="btn line" href={nativeMapsUrl(visit, platform)}>Directions</a>
                <a className="btn line" href={mapsDirectionsUrl(visit)}>Google Maps</a>
              </div>
            </article>
          ))}
        </section>
      ))}
      {selected && (
        <section className="panel stack" aria-label={`Visit ${selected.ticketNo}`}>
          <h2 className="mono">{selected.ticketNo}</h2>
          <p>{selected.customerName} · {selected.phone}</p>
          <p className="muted">{[selected.address, selected.areaName, selected.districtName, selected.pincode].filter(Boolean).join(" · ")}</p>
          <p>{selected.productDetails} · {selected.natureText || "Fault not recorded"}</p>
          <div className="filters">
            <a className="btn" href={`tel:${selected.phone}`}>Call customer</a>
            <a className="btn line" href={nativeMapsUrl(selected, platform)}>Directions</a>
            <button className="btn" onClick={() => locate("START", selected.id)}>In Progress</button>
            <button className="btn" onClick={() => locate("ARRIVE", selected.id)}>Arrived</button>
            <button className="btn line" onClick={() => void send("/api/field/hold", { complaintId: selected.id, reason: "Pending Parts" })}>Job on Hold</button>
          </div>
          <label className="stack">Fault / root cause
            <input aria-label="Fault or root cause" value={problem} onChange={(event) => setProblem(event.target.value)} />
          </label>
          <label className="stack">Work done
            <input aria-label="Solution" value={solution} onChange={(event) => setSolution(event.target.value)} />
          </label>
          <label className="stack">Spare part request
            <input aria-label="Spare part" value={spare} onChange={(event) => setSpare(event.target.value)} />
          </label>
          <button type="button" className="btn line" onClick={() => { if (spare.trim()) void send("/api/field/spare", { complaintId: selected.id, partName: spare.trim(), qty: 1 }); }}>Request spare</button>
          <SiteCapture complaintId={selected.id} ticketNo={selected.ticketNo} place={[selected.areaName, selected.districtName, selected.pincode].filter(Boolean).join(" · ")} uploadPath="/api/field/media" />
          <label className="stack">Faulty-part return photo
            <input aria-label="Faulty part photo" type="file" accept="image/*" capture="environment" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => void send("/api/field/note", { complaintId: selected.id, note: `Faulty part photo captured (${file.name})` });
              reader.readAsDataURL(file);
            }} />
          </label>
          <p className="muted">Portal tickets need a site photo, a running-pump video, and a signed JCR before closure.</p>
          <canvas ref={canvasRef} aria-label="Customer signature" width={320} height={90} onPointerDown={draw} onPointerMove={(event) => { if (event.buttons) draw(event); }} style={{ width: "100%", background: "#fff", borderRadius: 12, border: "1px solid #d5e4db" }} />
          <button type="button" className="btn" onClick={() => {
            const signature = canvasRef.current?.toDataURL("image/png");
            void send("/api/field/close", { complaintId: selected.id, problemText: problem, solutionText: solution, signature });
          }}>Submit for closure</button>
          <section>
            <h3>Customer 360°</h3>
            {!history.length && <p className="muted">No earlier complaints on this mobile.</p>}
            {history.map((row) => (
              <p key={row.ticketNo}><b className="mono">{row.ticketNo}</b> · {row.status} · {row.natureText || "Fault not recorded"} · {row.districtName}</p>
            ))}
          </section>
        </section>
      )}
    </main>
  );
}
