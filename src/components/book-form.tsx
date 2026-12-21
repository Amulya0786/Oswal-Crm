"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { showToast } from "@/components/toast";
import { CALL_TYPES, PRIORITIES } from "@/lib/labels";
import { PORTALS } from "@/lib/portal";
import { DEFAULT_PORTAL_RULES, ruleFor } from "@/lib/portal-penalty";
import { SERIAL_UNAVAILABLE_REASONS } from "@/lib/quality";
import { classifyLookup, parseIntakeMessage } from "@/lib/intake-parser";
import { formatDay } from "@/lib/time";

type Option = { id: string; name: string; stateId?: string; districtId?: string; companyId?: string; categoryId?: string | null; code?: string; companyCode?: string; type?: string; shortName?: string };
type Suggestion = { engineerId: string; name: string; score: number; reason: string; openCount: number };
type PlaceHit = { stateId: string; districtId: string; state: string; district: string; taluka?: string; offices?: string[] };

export function BookForm({ options, scope }: { options: Record<string, any>; scope: string }) {
  const router = useRouter();
  const lookupRef = useRef<HTMLInputElement | null>(null);
  const companies: Option[] = options.companies;
  const [companyId, setCompanyId] = useState(scope !== "all" ? scope : companies[0]?.id);
  const [stateId, setStateId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [callType, setCallType] = useState("BREAKDOWN");
  const [categoryId, setCategoryId] = useState("");
  const [productId, setProductId] = useState("");
  const [phone, setPhone] = useState("");
  const [serial, setSerial] = useState("");
  const [pincode, setPincode] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [portal, setPortal] = useState("");
  const [portalNo, setPortalNo] = useState("");
  const [brandId, setBrandId] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [priority, setPriority] = useState("NORMAL");
  const [natureId, setNatureId] = useState("");
  const [remarks, setRemarks] = useState("");
  const [address, setAddress] = useState("");
  const [village, setVillage] = useState("");
  const [saralId, setSaralId] = useState("");
  const [lookup, setLookup] = useState("");
  const [pinHint, setPinHint] = useState("");
  const [pinNote, setPinNote] = useState("");
  const [pinPlace, setPinPlace] = useState<PlaceHit | null>(null);
  const [suggestionsForDistrict, setSuggestionsForDistrict] = useState<string[]>([]);
  const [warning, setWarning] = useState<any>(null);
  const [ack, setAck] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [serialUnavailable, setSerialUnavailable] = useState(false);
  const [serialReason, setSerialReason] = useState("STICKER_MISSING");
  const [warranty, setWarranty] = useState("");
  const [history, setHistory] = useState<null | { customerId: string; name: string; complaints: { ticketNo: string; status: string; bookDate: string; technician: string | null }[] }>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [extraPlaces, setExtraPlaces] = useState<Option[]>([]);
  const [parserOpen, setParserOpen] = useState(false);
  const [parserText, setParserText] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [ticketNo, setTicketNo] = useState("");
  const [savedPhone, setSavedPhone] = useState("");

  const districts = [...(options.districts as Option[]), ...extraPlaces.filter((row) => row.stateId)].filter((row) => !stateId || row.stateId === stateId);
  const states = [...(options.states as Option[]), ...extraPlaces.filter((row) => !row.stateId)];
  const products = (options.products as Option[]).filter((row) => !categoryId || row.categoryId === categoryId);
  const brands = (options.brands as Option[]).filter((row) => row.companyId === companyId);
  const stateName = states.find((row) => row.id === stateId)?.name ?? pinPlace?.state ?? "";
  const districtName = districts.find((row) => row.id === districtId)?.name ?? pinPlace?.district ?? "";
  const sla = ruleFor(DEFAULT_PORTAL_RULES, portal, stateName);
  const slaDate = sla ? new Date(Date.now() + sla.slaDays * 86400000) : null;
  const recentCount = (history?.complaints ?? []).filter((row) => Date.now() - new Date(row.bookDate).getTime() <= 90 * 86400000).length;

  useEffect(() => { lookupRef.current?.focus(); }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        document.getElementById("book-complaint-form")?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (phone.replace(/\D/g, "").length < 10 && serial.length < 3 && saralId.trim().length < 3 && portalNo.trim().length < 3) return;
    const handle = setTimeout(async () => {
      const response = await fetch(`/api/desk/lookup?phone=${phone}&serial=${encodeURIComponent(serial)}&saral=${encodeURIComponent(saralId || portalNo)}&companyId=${companyId}`);
      if (!response.ok) return;
      const body = await response.json();
      setHistory(body.history ?? null);
      if (body.history?.name && !customerName) setCustomerName(body.history.name);
      setWarning(body.duplicates);
      if (body.customers?.[0]) {
        setCustomerName((current) => current || body.customers[0].name);
        if (body.customers[0].pincode) void applyPincode(body.customers[0].pincode);
        if (body.customers[0].address) setAddress(body.customers[0].address);
      }
      if (body.asset) {
        if (body.asset.productId) setProductId(body.asset.productId);
        if (body.asset.categoryId) setCategoryId(body.asset.categoryId);
        if (body.asset.brandId) setBrandId(body.asset.brandId);
        if (body.asset.purchaseDate) setPurchaseDate(String(body.asset.purchaseDate).slice(0, 10));
        setWarranty(body.asset.warrantyUntil && new Date(body.asset.warrantyUntil).getTime() >= Date.now() ? "In Warranty" : body.asset.warrantyUntil ? "Out of Warranty" : "Warranty not recorded");
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [phone, serial, saralId, portalNo, companyId]);

  useEffect(() => {
    if (!companyId || (!pincode && !districtId)) return;
    const handle = setTimeout(async () => {
      const response = await fetch(`/api/desk/suggest?companyId=${companyId}&pincode=${pincode}&districtId=${districtId}&stateId=${stateId}&productId=${productId}&callType=${callType}`);
      if (response.ok) setSuggestions((await response.json()).suggestions ?? []);
    }, 250);
    return () => clearTimeout(handle);
  }, [companyId, pincode, districtId, stateId, productId, callType]);

  const suggested = useMemo(() => suggestions[0], [suggestions]);

  async function applyPincode(value: string) {
    const code = value.replace(/\D/g, "").slice(0, 6);
    setPincode(code);
    setPinNote("");
    if (!/^[1-9]\d{5}$/.test(code)) {
      setPinHint("");
      setPinPlace(null);
      return;
    }
    const response = await fetch(`/api/desk/pincode?code=${code}`);
    const hit = await response.json();
    if (!response.ok) {
      setPinHint(hit.error ?? "Pincode not found");
      setPinPlace(null);
      return;
    }
    setExtraPlaces((current) => [...current.filter((row) => row.id !== hit.stateId && row.id !== hit.districtId), { id: hit.stateId, name: hit.state }, { id: hit.districtId, name: hit.district, stateId: hit.stateId }]);
    setStateId(hit.stateId);
    setDistrictId(hit.districtId);
    setVillage(hit.offices?.[0] || hit.taluka || "");
    setPinPlace(hit);
    setPinHint(`${hit.district}, ${hit.state}${hit.taluka ? ` · ${hit.taluka}` : ""}`);
  }

  async function changeState(next: string) {
    setStateId(next);
    setDistrictId("");
    if (pincode) {
      setPincode("");
      setPinHint("");
      setPinPlace(null);
      setPinNote("Pincode cleared because State changed");
    }
  }

  async function changeDistrict(next: string) {
    setDistrictId(next);
    const row = districts.find((item) => item.id === next);
    if (row?.stateId) setStateId(row.stateId);
    if (!pincode || !row) return;
    const response = await fetch(`/api/desk/pincode?code=${pincode}`);
    const hit = await response.json();
    if (response.ok && hit.districtId !== next) {
      setPincode("");
      setPinHint("");
      setPinPlace(null);
      setPinNote("Pincode cleared because District changed");
      const reverse = await fetch(`/api/desk/pincode?state=${encodeURIComponent(states.find((state) => state.id === (row.stateId || stateId))?.name ?? "")}&district=${encodeURIComponent(row.name)}`);
      if (reverse.ok) setSuggestionsForDistrict(((await reverse.json()).rows ?? []).slice(0, 5).map((item: { code: string }) => item.code));
    }
  }

  async function runLookup() {
    const parsed = classifyLookup(lookup);
    if (parsed.kind === "phone") setPhone(parsed.value);
    else if (parsed.kind === "pincode") await applyPincode(parsed.value);
    else if (parsed.kind === "serial") setSerial(parsed.value);
    else { setPortalNo(parsed.value); setSaralId(parsed.value); }
  }

  function applyParser() {
    const parsed = parseIntakeMessage(parserText);
    if (parsed.phone) setPhone(parsed.phone);
    if (parsed.customerName) setCustomerName(parsed.customerName);
    if (parsed.serialNo) setSerial(parsed.serialNo);
    if (parsed.portalNo) setPortalNo(parsed.portalNo);
    if (parsed.saralId) setSaralId(parsed.saralId);
    if (parsed.pincode) void applyPincode(parsed.pincode);
    setParserOpen(false);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    if (!natureId && !remarks.trim()) {
      setPending(false);
      setError("Choose a fault or add remarks");
      return;
    }
    if (phone.replace(/\D/g, "").length !== 10) {
      setPending(false);
      setError("Enter a 10-digit mobile");
      return;
    }
    const response = await fetch("/api/desk/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId,
        customerName,
        phone,
        address,
        stateId,
        districtId,
        pincode,
        callType,
        categoryId: categoryId || null,
        productId: productId || null,
        brandId: brandId || null,
        purchaseDate: purchaseDate || null,
        source: "CALL",
        engineerId: null,
        assignMode: "none",
        acknowledgeDuplicate: ack,
        duplicateOverrideReason: overrideReason,
        serialUnavailable,
        serialUnavailableReason: serialUnavailable ? serialReason : null,
        serialNo: serialUnavailable ? "" : serial,
        priority,
        natureId: natureId || null,
        natureText: remarks || null,
        portal: portal || null,
        portalNo: portalNo || null,
        saralId: saralId || null,
        schemeName: village || null,
      }),
    });
    const body = await response.json().catch(() => ({ error: "Could not save, please retry" }));
    setPending(false);
    if (response.status === 409) {
      setWarning({ reason: body.reason, open: body.duplicates ?? [] });
      setError(body.reason ?? body.error);
      return;
    }
    if (!response.ok) {
      setError(body.error ?? "Could not book");
      showToast(body.error ?? "Could not book");
      return;
    }
    setSavedPhone(phone);
    setTicketNo(body.ticketNo);
    router.refresh();
  }

  async function followUp() {
    const ticket = warning?.open?.[0]?.ticketNo;
    if (!ticket) return;
    const response = await fetch(`/api/desk/complaints/${ticket}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "note", note: remarks || `Follow-up from booking for ${phone}` }),
    });
    showToast(response.ok ? `Follow-up note added to ${ticket}` : "Could not add the follow-up note");
  }

  function bookAnother() {
    setTicketNo("");
    setSerial("");
    setRemarks("");
    setNatureId("");
    setPortalNo("");
    setWarning(null);
    setAck(false);
  }

  return (
    <div className="book-workspace">
      <div className="book-intake">
        <input ref={lookupRef} aria-label="Universal lookup" value={lookup} onChange={(event) => setLookup(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void runLookup(); } }} placeholder="Mobile, serial no., Saral ID, or portal ticket" />
        <button type="button" className="btn" onClick={() => void runLookup()}>Fill Customer &amp; Pump</button>
        <button type="button" className="btn line" onClick={() => setParserOpen(true)}>Paste WhatsApp / Email</button>
      </div>
      {ticketNo && (
        <section className="book-success">
          <div>
            <b className="mono">{ticketNo}</b>
            <span>{sla && slaDate ? `${portal || "Portal"} · ${sla.slaDays * 24}-hr SLA · ₹${sla.penaltyPerDay}/day penalty after ${formatDay(slaDate)}` : "No portal SLA on this ticket"}</span>
          </div>
          <button type="button" className="btn line" onClick={() => void navigator.clipboard.writeText(ticketNo)}>Copy Ticket ID</button>
          <a className="btn line" href={`https://wa.me/91${savedPhone}?text=${encodeURIComponent(`Oswal: complaint ${ticketNo} is registered.`)}`}>Send WhatsApp Update</a>
          <button type="button" className="btn line" onClick={bookAnother}>Book Another for Same Customer</button>
          <a className="btn" href={`/complaints/${ticketNo}`}>Open Ticket</a>
        </section>
      )}
      <form id="book-complaint-form" className="book-layout" onSubmit={(event) => void onSubmit(event)}>
        <div className="book-main">
          <section className="book-card">
            <header className="book-card-head"><span>1</span><div><h2>Customer &amp; Location</h2><p>Mobile, name, and the India Post pincode.</p></div></header>
            <div className="book-grid">
              <label className="field span-4"><span className="field-label">Mobile *</span><input value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, "").slice(0, 10))} required /></label>
              <label className="field span-8"><span className="field-label">Customer name *</span><input value={customerName} onChange={(event) => setCustomerName(event.target.value)} required /></label>
              <label className="field span-4"><span className="field-label">Pincode</span><input aria-label="Pincode" inputMode="numeric" maxLength={6} value={pincode} onChange={(event) => void applyPincode(event.target.value)} />{pinHint && <span className="pill good">{pinHint}</span>}{pinNote && <span className="muted">{pinNote}</span>}</label>
              <label className="field span-4"><span className="field-label">State</span><select aria-label="State" value={stateId} onChange={(event) => void changeState(event.target.value)}><option value="">State</option>{states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">District *</span><select aria-label="District" value={districtId} onChange={(event) => void changeDistrict(event.target.value)}><option value="">District</option>{districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}</select></label>
              <label className="field span-6"><span className="field-label">Village / post office</span><input value={village} onChange={(event) => setVillage(event.target.value)} /></label>
              <label className="field span-6"><span className="field-label">Address</span><input value={address} onChange={(event) => setAddress(event.target.value)} /></label>
              {suggestionsForDistrict.length > 0 && <p className="span-12 muted">Valid pincodes: {suggestionsForDistrict.map((code) => <button type="button" key={code} className="chip" onClick={() => void applyPincode(code)}>{code}</button>)}</p>}
            </div>
            <details className="filter-more"><summary>Optional details</summary><label className="field"><span className="field-label">Company</span><select value={companyId} onChange={(event) => setCompanyId(event.target.value)}>{companies.map((company) => <option key={company.id} value={company.id}>{company.shortName}</option>)}</select></label></details>
          </section>
          <section className="book-card">
            <header className="book-card-head"><span>2</span><div><h2>Product &amp; Govt Portal</h2><p>Serial, warranty, and the portal ticket.</p></div></header>
            <div className="book-grid">
              <label className="field span-6"><span className="field-label">Serial number</span><input value={serial} onChange={(event) => setSerial(event.target.value)} disabled={serialUnavailable} />{warranty && <span className="pill info">{warranty}</span>}</label>
              <label className="field span-6"><span className="field-label">Product</span><select value={productId} onChange={(event) => setProductId(event.target.value)}><option value="">Product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">Brand</span><select value={brandId} onChange={(event) => setBrandId(event.target.value)}><option value="">Brand</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">Portal</span><select value={portal} onChange={(event) => setPortal(event.target.value)}><option value="">Direct</option>{PORTALS.filter((item) => item.id !== "NONE").map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">Portal ticket no.</span><input value={portalNo} onChange={(event) => setPortalNo(event.target.value)} /></label>
              <label className="chip span-12"><input type="checkbox" checked={serialUnavailable} onChange={(event) => setSerialUnavailable(event.target.checked)} /> Serial not available</label>
              {serialUnavailable && <select value={serialReason} onChange={(event) => setSerialReason(event.target.value)}>{SERIAL_UNAVAILABLE_REASONS.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}</select>}
              {portal === "MSEDCL" && <div className="banner span-12">MSEDCL needs the consumer number, subdivision, and a running-pump site video before portal closure.</div>}
              {callType === "INSURANCE" && <div className="banner span-12">Insurance checklist: FIR, surveyor visit, and claim documents.</div>}
              {callType === "INSTALLATION" && <div className="banner span-12">Installation checks: borewell ready and civil work done.</div>}
            </div>
          </section>
          <section className="book-card">
            <header className="book-card-head"><span>3</span><div><h2>Issue, Priority &amp; Assignment</h2><p>Fault, priority, and remarks.</p></div></header>
            <div className="fault-chips">{(options.issues as Option[]).slice(0, 8).map((issue) => <button type="button" key={issue.id} className={`chip ${natureId === issue.id ? "on" : ""}`} onClick={() => setNatureId(issue.id)}>{issue.name}</button>)}</div>
            <div className="fault-chips">{PRIORITIES.map((item) => <button type="button" key={item.id} className={`chip ${priority === item.id ? "on" : ""}`} onClick={() => setPriority(item.id)}>{item.label}</button>)}</div>
            <div className="fault-chips">{CALL_TYPES.map((item) => <button type="button" key={item.id} className={`chip ${callType === item.id ? "on" : ""}`} onClick={() => setCallType(item.id)}>{item.label}</button>)}</div>
            <label className="field"><span className="field-label">Remarks</span><input value={remarks} onChange={(event) => setRemarks(event.target.value)} /></label>
            <p className="book-note">{suggested ? `Suggested later: ${suggested.name}` : "Unassigned until a state head confirms."}</p>
          </section>
        </div>
        <aside className="book-side">
          <section className="book-card">
            <h2>Warranty &amp; portal SLA</h2>
            <p>{warranty || "Enter a serial to check warranty."}</p>
            <p>{sla && slaDate ? `${portal} · ${sla.slaDays * 24}-hr SLA · ₹${sla.penaltyPerDay}/day penalty after ${formatDay(slaDate)}` : "Choose a govt portal to see the SLA deadline."}</p>
          </section>
          <section className="book-card">
            <h2>India Post location</h2>
            <p>{pinHint || "Enter a 6-digit pincode."}</p>
          </section>
          <section className="book-card">
            <h2>Duplicate / repeat-site shield</h2>
            {recentCount >= 2 && <p><span className="pill warn">{recentCount} complaints in 90 days</span></p>}
            {warning?.reason ? <p>{warning.reason}</p> : <p className="muted">No open duplicate yet.</p>}
            {(warning?.open ?? []).map((row: { ticketNo: string }) => <a key={row.ticketNo} href={`/complaints/${row.ticketNo}`}>Open {row.ticketNo}</a>)}
            {warning?.reason && <button type="button" className="btn line" onClick={() => void followUp()}>Add Follow-up Note to Existing Ticket</button>}
            {warning?.reason && <label><input type="checkbox" checked={ack} onChange={(event) => setAck(event.target.checked)} /> Override</label>}
            {warning?.reason && <input value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} placeholder="Reason" />}
          </section>
          <section className="book-card">
            <h2>Past complaints</h2>
            {!history?.complaints.length && <p className="muted">No earlier complaints for this mobile.</p>}
            {history?.complaints.map((row) => <p key={row.ticketNo}><a href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</a> · {row.status} · {formatDay(row.bookDate)}</p>)}
          </section>
        </aside>
        {error && <div className="banner bad">{error}</div>}
        <div className="book-sticky">
          <span className="muted">Ctrl+Enter logs the complaint</span>
          <button type="button" className="btn line" onClick={() => window.location.reload()}>Cancel</button>
          <button type="button" className="btn line" onClick={() => { localStorage.setItem("oswal-book-draft", JSON.stringify({ phone, customerName, pincode, serial })); showToast("Draft saved on this computer"); }}>Save Draft</button>
          <button className="btn" disabled={pending}>{pending ? "Logging…" : "Log Complaint"}</button>
        </div>
      </form>
      {parserOpen && (
        <div className="parser-modal" role="dialog" aria-label="Paste from WhatsApp or email">
          <section className="book-card">
            <h2>Paste WhatsApp / Email</h2>
            <textarea value={parserText} onChange={(event) => setParserText(event.target.value)} rows={8} placeholder="Paste the forwarded message" />
            <ParserPreview text={parserText} />
            <div className="book-actions">
              <button type="button" className="btn line" onClick={() => setParserOpen(false)}>Cancel</button>
              <button type="button" className="btn" onClick={applyParser}>Apply parsed details</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function ParserPreview({ text }: { text: string }) {
  const parsed = parseIntakeMessage(text);
  return <p className="muted">Mobile {parsed.phone || "—"} · Name {parsed.customerName || "—"} · Pincode {parsed.pincode || "—"} · Serial {parsed.serialNo || "—"} · Portal {parsed.portalNo || parsed.saralId || "—"}</p>;
}
