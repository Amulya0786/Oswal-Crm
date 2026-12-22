"use client";

import { useEffect, useState } from "react";

const TEMPLATES = [
  ["Ticket logged", "Oswal: complaint {{ticketNo}} is registered for {{customerName}}.", "ओसवाल: शिकायत {{ticketNo}} {{customerName}} के नाम दर्ज हो गई है।"],
  ["Engineer assigned", "Oswal: {{ticketNo}} is assigned to {{engineer}}.", "ओसवाल: {{ticketNo}} तकनीशियन {{engineer}} को दिया गया है।"],
  ["Ticket closed", "Oswal: {{ticketNo}} is closed. Please rate the visit.", "ओसवाल: {{ticketNo}} बंद हो गई है। कृपया विज़िट का मूल्यांकन करें।"],
  ["Happy calling", "Oswal: {{ticketNo}} is closed. Reply with 1 to 5.", "ओसवाल: {{ticketNo}} बंद हो गई है। 1 से 5 का उत्तर दें।"],
] as const;

export function IntegrationsHub() {
  const [data, setData] = useState<any>(null);
  const [message, setMessage] = useState("");
  async function load() {
    const response = await fetch("/api/desk/integrations");
    setData(await response.json());
  }
  useEffect(() => { void load(); }, []);
  async function save(form: HTMLFormElement) {
    const body = Object.fromEntries(new FormData(form).entries());
    const response = await fetch("/api/desk/integrations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json();
    setMessage(response.ok ? "Saved. Secrets stay masked." : payload.error);
    await load();
  }
  async function copy(path: string) {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    setMessage("Webhook URL copied.");
  }
  if (!data) return <p>Loading integrations…</p>;
  if (data.error) return <div className="banner bad">{data.error}</div>;
  return (
    <div>
      <div className="page-head"><div><h1>Integrations</h1><p className="muted">Connect WhatsApp, cloud telephony, and Sentry when the keys are ready. Unconfigured channels stay a safe no-op.</p></div></div>
      {message && <div className="banner">{message}</div>}
      <div className="cards">
        <section className="panel">
          <h2>WhatsApp Business API <span className={`pill ${data.whatsapp.connected ? "good" : "warn"}`}>{data.whatsapp.connected ? "Connected" : "Ready to Connect"}</span></h2>
          <form className="stack" onSubmit={(event) => { event.preventDefault(); void save(event.currentTarget); }}>
            <label className="stack">Provider
              <select name="whatsappProvider" defaultValue={data.whatsapp.provider}>
                <option value="meta">Meta Cloud API</option>
                <option value="wati">Wati</option>
                <option value="interakt">Interakt</option>
              </select>
            </label>
            <label className="stack">Access token<input name="whatsappToken" placeholder={data.whatsapp.token || "Paste token"} autoComplete="off" /></label>
            <label className="stack">Phone number ID<input name="whatsappPhoneId" placeholder={data.whatsapp.phoneId || "Phone number ID"} autoComplete="off" /></label>
            <input type="hidden" name="telephonyProvider" value={data.telephony.provider} />
            <button className="btn">Save WhatsApp</button>
          </form>
          <p className="muted">Webhook {data.whatsapp.webhook}</p>
          <button type="button" className="btn line" onClick={() => copy(data.whatsapp.webhook)}>Copy webhook URL</button>
          <div className="stack" style={{ marginTop: 12 }}>
            {TEMPLATES.map(([title, en, hi]) => <p key={title}><b>{title}</b><br />{en}<br /><span className="muted">{hi}</span></p>)}
          </div>
        </section>
        <section className="panel">
          <h2>Cloud Telephony / IVR <span className={`pill ${data.telephony.connected ? "good" : "warn"}`}>{data.telephony.connected ? "Connected" : "Ready to Connect"}</span></h2>
          <form className="stack" onSubmit={(event) => { event.preventDefault(); void save(event.currentTarget); }}>
            <label className="stack">Provider
              <select name="telephonyProvider" defaultValue={data.telephony.provider}>
                <option value="exotel">Exotel</option>
                <option value="knowlarity">Knowlarity</option>
                <option value="ozonetel">Ozonetel</option>
              </select>
            </label>
            <label className="stack">API key<input name="telephonyKey" placeholder={data.telephony.key || "Paste API key"} autoComplete="off" /></label>
            <label className="stack">Account SID<input name="telephonySid" placeholder={data.telephony.sid || "Account SID"} autoComplete="off" /></label>
            <input type="hidden" name="whatsappProvider" value={data.whatsapp.provider} />
            <button className="btn">Save telephony</button>
          </form>
          <p className="muted">Webhook {data.telephony.webhook}</p>
          <button type="button" className="btn line" onClick={() => copy(data.telephony.webhook)}>Copy webhook URL</button>
          <p className="muted">Screen-pop lookup: /api/desk/caller-lookup?phone=</p>
        </section>
        <section className="panel">
          <h2>Sentry <span className={`pill ${data.sentry.connected ? "good" : "warn"}`}>{data.sentry.connected ? "Connected" : "Ready to Connect"}</span></h2>
          <p>{data.sentry.connected ? "SENTRY_DSN is set. Client, server, and API errors are captured." : "Set SENTRY_DSN in the environment. Until then monitoring stays off."}</p>
          <button type="button" className="btn" onClick={async () => {
            const response = await fetch("/api/desk/integrations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sentry-test" }) });
            const payload = await response.json();
            setMessage(payload.detail ?? (payload.sent ? "Test event sent." : "Test event was not sent."));
          }}>Send test event</button>
        </section>
      </div>
    </div>
  );
}
