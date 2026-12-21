"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { showToast } from "@/components/toast";
import { CALL_TYPES, labelOf, PRIORITIES, SOURCES, STATUSES } from "@/lib/labels";
import { PORTALS } from "@/lib/portal";
import { SERIAL_UNAVAILABLE_REASONS } from "@/lib/quality";
import { formatDay } from "@/lib/time";

type Option = { id: string; name: string; stateId?: string; districtId?: string; companyId?: string; categoryId?: string | null; code?: string; companyCode?: string; type?: string; shortName?: string; accent?: string; legalName?: string };
type Suggestion = { engineerId: string; name: string; score: number; reason: string; openCount: number };

export function BookForm({ options, scope }: { options: Record<string, any>; scope: string }) {
  const router = useRouter();
  const companies: Option[] = options.companies;
  const [companyId, setCompanyId] = useState(scope !== "all" ? scope : companies[0]?.id);
  const [stateId, setStateId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [areaId, setAreaId] = useState("");
  const [callType, setCallType] = useState("BREAKDOWN");
  const [categoryId, setCategoryId] = useState("");
  const [productId, setProductId] = useState("");
  const [phone, setPhone] = useState("");
  const [serial, setSerial] = useState("");
  const [pincode, setPincode] = useState("");
  const [customer, setCustomer] = useState<any>(null);
  const [warning, setWarning] = useState<any>(null);
  const [ack, setAck] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [serialUnavailable, setSerialUnavailable] = useState(false);
  const [serialReason, setSerialReason] = useState("STICKER_MISSING");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [engineerId, setEngineerId] = useState("");
  const [assignMode] = useState<"none">("none");
  const [step, setStep] = useState(1);
  const [split, setSplit] = useState(true);
  const [areaQuery, setAreaQuery] = useState("");
  const [areaHits, setAreaHits] = useState<{ id: string; label: string }[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [ticketNo, setTicketNo] = useState("");
  const [tehsilId, setTehsilId] = useState("");
  const [tehsils, setTehsils] = useState<{ id: string; label: string }[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [portal, setPortal] = useState("");
  const [brandId, setBrandId] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [autoFilled, setAutoFilled] = useState(false);
  const [pinHint, setPinHint] = useState("");
  const [saralId, setSaralId] = useState("");
  const [history, setHistory] = useState<null | {
    customerId: string;
    name: string;
    assets: { id: string; label: string; warranty: string; amc: string }[];
    complaints: { ticketNo: string; status: string; bookDate: string; technician: string | null; problem: string | null; resolution: string | null; spares: string[]; repeatOfTicket: string | null }[];
  }>(null);

  const [extraPlaces, setExtraPlaces] = useState<Option[]>([]);
  const districts = [...(options.districts as Option[]), ...extraPlaces.filter((row) => row.stateId)].filter((row) => !stateId || row.stateId === stateId);
  const states = [...(options.states as Option[]), ...extraPlaces.filter((row) => !row.stateId)];
  const areas = (options.areas as Option[]).filter((row) => !districtId || row.districtId === districtId);
  const categories = (options.categories ?? []) as Option[];
  const products = (options.products as Option[]).filter((row) => !categoryId || row.categoryId === categoryId);
  const brands = (options.brands as Option[]).filter((row) => row.companyId === companyId);


  useEffect(() => {
    if (phone.replace(/\D/g, "").length < 10 && serial.length < 3 && saralId.trim().length < 3) return;
    const handle = setTimeout(async () => {
      const response = await fetch(`/api/desk/lookup?phone=${phone}&serial=${encodeURIComponent(serial)}&saral=${encodeURIComponent(saralId)}&companyId=${companyId}`);
      if (!response.ok) { showToast("Lookup failed"); return; }
      const body = await response.json();
      setCustomer(body.customers?.[0] ?? null);
      setHistory(body.history ?? null);
      if (body.history?.name) setCustomerName(body.history.name);
      setWarning(body.duplicates);
      if (body.customers?.[0]) {
        setStateId(body.customers[0].stateId ?? "");
        setDistrictId(body.customers[0].districtId ?? "");
        setAreaId(body.customers[0].areaId ?? "");
      }
      if (body.asset) {
        if (body.asset.productId) setProductId(body.asset.productId);
        if (body.asset.categoryId) setCategoryId(body.asset.categoryId);
        if (body.asset.brandId) setBrandId(body.asset.brandId);
        if (body.asset.purchaseDate) setPurchaseDate(String(body.asset.purchaseDate).slice(0, 10));
        if (body.asset.companyId) setCompanyId(body.asset.companyId);
        setAutoFilled(true);
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [phone, serial, saralId, companyId]);

  useEffect(() => {
    if (!companyId || (!pincode && !districtId)) return;
    const handle = setTimeout(async () => {
      const response = await fetch(`/api/desk/suggest?companyId=${companyId}&pincode=${pincode}&districtId=${districtId}&stateId=${stateId}&productId=${productId}&callType=${callType}`);
      if (!response.ok) { showToast("Could not suggest a technician"); return; }
      const body = await response.json();
      setSuggestions(body.suggestions ?? []);
    }, 250);
    return () => clearTimeout(handle);
  }, [companyId, pincode, districtId, stateId, productId, callType, assignMode]);

  const suggested = useMemo(() => suggestions.find((row) => row.engineerId === engineerId) ?? suggestions[0], [suggestions, engineerId]);

  function companyIdForCategory(id: string) {
    const category = categories.find((row) => row.id === id);
    return companies.find((company) => company.code === category?.companyCode)?.id;
  }

  function chooseCategory(id: string) {
    setCategoryId(id);
    const nextCompany = companyIdForCategory(id);
    if (nextCompany) setCompanyId(nextCompany);
    const current = (options.products as Option[]).find((row) => row.id === productId);
    if (current && current.categoryId !== id) setProductId("");
  }

  function chooseProduct(id: string) {
    setProductId(id);
    const product = (options.products as Option[]).find((row) => row.id === id);
    if (!product?.categoryId) return;
    setCategoryId(product.categoryId);
    const nextCompany = companyIdForCategory(product.categoryId);
    if (nextCompany) setCompanyId(nextCompany);
  }

  async function scanSerial() {
    const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (source: CanvasImageSource) => Promise<{ rawValue?: string }[]> } }).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot scan a code. Type the serial, or mark it not available.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();
      await new Promise((resolve) => setTimeout(resolve, 400));
      const codes = await new Detector({ formats: ["qr_code", "code_128", "code_39", "ean_13", "code_93"] }).detect(video);
      stream.getTracks().forEach((track) => track.stop());
      const value = codes[0]?.rawValue?.trim();
      if (!value) setError("No code in the frame. Try again, or type the serial.");
      else { setSerial(value); setSerialUnavailable(false); setError(""); }
    } catch {
      setError("The camera could not be opened. Type the serial, or mark it not available.");
    }
  }

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError("");
    if (phone.replace(/\D/g, "").length !== 10) {
      setPending(false);
      setError("Enter a 10-digit mobile");
      showToast("Enter a 10-digit mobile");
      return;
    }
    const payload = Object.fromEntries(formData.entries());
    const response = await fetch("/api/desk/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        companyId,
        stateId,
        districtId,
        areaId,
        tehsilId: tehsilId || null,
        callType,
        categoryId: categoryId || null,
        productId: productId || null,
        brandId: brandId || payload.brandId || null,
        purchaseDate: purchaseDate || payload.purchaseDate || null,
        source: payload.source || "CALL",
        engineerId: null,
        assignMode: "none",
        acknowledgeDuplicate: ack,
        duplicateOverrideReason: overrideReason,
        serialUnavailable,
        serialUnavailableReason: serialUnavailable ? serialReason : null,
        serialNo: serialUnavailable ? "" : serial,
        priority: payload.priority,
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
      const message = body.error ?? "Could not book";
      setError(message);
      showToast(message);
      return;
    }
    setTicketNo(body.ticketNo);
    router.refresh();
  }

  useEffect(() => {
    if (!districtId) { setTehsils([]); return; }
    void fetch(`/api/desk/geo?kind=tehsil&districtId=${districtId}&q=`).then(async (response) => {
      if (response.ok) setTehsils((await response.json()).rows ?? []);
    });
  }, [districtId]);

  const districtName = districts.find((row) => row.id === districtId)?.name;
  const productName = products.find((row) => row.id === productId)?.name;
  return (
    <form action={onSubmit} className="book-pro">
      {ticketNo && (
        <section className="panel stack">
          <h2>Complaint saved</h2>
          <p className="mono">{ticketNo}</p>
          <p>The state head will assign a technician. The customer can track it, and the SMS or WhatsApp hook runs when those channels are configured.</p>
          <a className="btn" href={`/complaints/${ticketNo}`}>Open the complaint</a>
        </section>
      )}
      <section className="book-card">
        <header className="book-card-head"><span>1</span><div><h2>Customer &amp; Site Details</h2><p>Who called, and where the product is installed.</p></div></header>
        <div className="book-grid">
          <label className="field span-4"><span className="field-label">Mobile <span className="req">*</span></span><input name="phone" inputMode="numeric" maxLength={10} pattern="[6-9][0-9]{9}" value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, "").slice(0, 10))} required /></label>
          <label className="field span-8"><span className="field-label">Customer name <span className="req">*</span></span><input name="customerName" required value={customerName} onChange={(event) => setCustomerName(event.target.value)} /></label>
          <label className="field span-6"><span className="field-label">Serial number</span><input name="serialNo" value={serial} onChange={(event) => { setSerial(event.target.value); if (event.target.value.trim()) setSerialUnavailable(false); }} disabled={serialUnavailable} /></label>
          <div className="field span-6 serial-row">
            <span className="field-label">Serial</span>
            <div className="serial-actions">
              <button type="button" className="btn line" onClick={() => void scanSerial()}>Scan</button>
              <label className="chip"><input type="checkbox" checked={serialUnavailable} onChange={(event) => { setSerialUnavailable(event.target.checked); if (event.target.checked) setSerial(""); }} /> Serial not available</label>
            </div>
          </div>
        </div>
        {serialUnavailable && (
          <select value={serialReason} onChange={(event) => setSerialReason(event.target.value)}>
            {SERIAL_UNAVAILABLE_REASONS.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
          </select>
        )}
        {customer && <p>Found {customer.name} · {customer.company?.shortName} · {customer.district?.name}</p>}
        {phone.replace(/\D/g, "").length >= 10 && (
          <div className="history-panel">
            <div className="section-head"><h2>History for this mobile</h2>{history?.customerId && <a href={`/customers/${history.customerId}`}>Customer 360</a>}</div>
            {!history && <p className="muted">No earlier complaints for this mobile.</p>}
            {history && (
              <>
                <p>{history.assets.length ? history.assets.map((asset) => <span key={asset.id}>{asset.label} · {asset.warranty} · {asset.amc}<br /></span>) : <span className="muted">No installed product on record. </span>}</p>
                {!history.complaints.length && <p className="muted">No complaints yet.</p>}
                {history.complaints.map((row) => (
                  <p key={row.ticketNo}>
                    <a className="mono" href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</a>
                    {" "}· {labelOf(STATUSES, row.status)} · {formatDay(row.bookDate)} · {row.technician ?? "Unassigned"}
                    <span className="muted"> · {row.problem ?? "Problem not recorded"}{row.resolution ? ` · ${row.resolution}` : ""}{row.spares.length ? ` · Spares ${row.spares.join(", ")}` : ""}{row.repeatOfTicket ? ` · repeat of ${row.repeatOfTicket}` : ""}</span>
                  </p>
                ))}
              </>
            )}
          </div>
        )}
        {warning?.reason && (
          <div className="banner">
            {warning.reason}{" "}
            {(warning.open ?? warning.duplicates ?? warning.recentWeek ?? []).map((row: { ticketNo: string }) => (
              <a key={row.ticketNo} href={`/complaints/${row.ticketNo}`}>Open {row.ticketNo}</a>
            ))}
            <label><input type="checkbox" checked={ack} onChange={(event) => setAck(event.target.checked)} /> Override</label>
            <input value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} placeholder="Reason" />
          </div>
        )}
        <div className="book-grid book-grid-follow">
          <label className="field span-12"><span className="field-label">Address</span><input name="address" defaultValue={customer?.address ?? ""} key={`${customer?.id ?? "new"}-address`} /></label>
          <label className="field span-4"><span className="field-label">Pincode</span><input name="pincode" aria-label="Pincode" inputMode="numeric" maxLength={6} value={pincode} onChange={async (event) => {
            const value = event.target.value.replace(/\D/g, "").slice(0, 6);
            setPincode(value);
            if (/^[1-9]\d{5}$/.test(value)) {
              const response = await fetch(`/api/desk/pincode?code=${value}`);
              const hit = await response.json();
              if (response.ok) {
                setExtraPlaces((current) => [...current.filter((row) => row.id !== hit.stateId && row.id !== hit.districtId), { id: hit.stateId, name: hit.state }, { id: hit.districtId, name: hit.district, stateId: hit.stateId }]);
                setStateId(hit.stateId);
                setDistrictId(hit.districtId);
                if (hit.taluka) setAreaQuery(hit.offices?.[0] || hit.taluka);
                setPinHint(`${hit.state} · ${hit.district}${hit.taluka ? ` · ${hit.taluka}` : ""}`);
              } else setPinHint(hit.error ?? "Pincode not found");
            } else setPinHint("");
          }} />{pinHint && <span className="muted">{pinHint}</span>}</label>
          <label className="field span-4"><span className="field-label">State</span><select aria-label="State" value={stateId} onChange={(event) => { setStateId(event.target.value); setDistrictId(""); setTehsilId(""); }}>
            <option value="">State</option>
            {states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}
          </select></label>
          <label className="field span-4"><span className="field-label">District <span className="req">*</span></span><select value={districtId} onChange={(event) => { const id = event.target.value; setDistrictId(id); const row = districts.find((item) => item.id === id); if (row?.stateId) setStateId(row.stateId); }}>
            <option value="">District</option>
            {districts.filter((district) => !stateId || district.stateId === stateId).map((district) => <option key={district.id} value={district.id}>{district.name}, {states.find((state) => state.id === district.stateId)?.name}</option>)}
          </select></label>
        </div>
      </section>
      <section className="book-card">
        <header className="book-card-head"><span>2</span><div><h2>Product &amp; Serial Information</h2><p>Product, serial, portal, Saral, and the portal ticket number.</p></div></header>
        <div className="book-grid">
          <label className="field span-6"><span className="field-label">Product</span><select value={productId} onChange={(event) => chooseProduct(event.target.value)}><option value="">Product</option>{(options.products as Option[]).map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
          {!autoFilled && <label className="field span-6"><span className="field-label">Category</span><select value={categoryId} onChange={(event) => chooseCategory(event.target.value)}>
            <option value="">Product category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>}
          <label className="field span-4"><span className="field-label">Brand</span><select name="brandId" value={brandId} onChange={(event) => setBrandId(event.target.value)}><option value="">Brand</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
          <label className="field span-4"><span className="field-label">Purchase date</span><input name="purchaseDate" placeholder="dd/mm/yyyy" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></label>
          {autoFilled && <p className="field span-4 muted">Brand, category, and purchase date were filled from the serial or product. You can still edit them.</p>}
          <label className="field span-4"><span className="field-label">Portal</span><select name="portal" value={portal} onChange={(event) => setPortal(event.target.value)}><option value="">Not set</option>{PORTALS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="field span-4"><span className="field-label">Portal ticket no.</span><input name="portalNo" /></label>
          <label className="field span-4"><span className="field-label">Saral / beneficiary id</span><input name="saralId" value={saralId} onChange={(event) => setSaralId(event.target.value)} /></label>
          {portal === "MSEDCL" && <>
            <label className="field span-4"><span className="field-label">MSEDCL request no.</span><input name="msedclRequestNo" /></label>
            <label className="field span-4"><span className="field-label">MSEDCL status</span><input name="msedclStatus" /></label>
            <label className="field span-4"><span className="field-label">Request subtype</span><input name="requestSubtype" /></label>
            <label className="field span-4"><span className="field-label">MSEDCL consumer no.</span><input name="msedclConsumerNo" /></label>
            <label className="field span-4"><span className="field-label">Subdivision</span><input name="msedclSubdivision" /></label>
          </>}
        </div>
      </section>
      <section className="book-card">
        <header className="book-card-head"><span>3</span><div><h2>Complaint Details &amp; Assignment</h2><p>Call type, nature of complaint, and remarks.</p></div></header>
        <div className="book-grid">
          <label className="field span-4"><span className="field-label">Call type <span className="req">*</span></span><select value={callType} onChange={(event) => setCallType(event.target.value)}>{CALL_TYPES.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}</select></label>
          <label className="field span-4"><span className="field-label">Nature of complaint <span className="req">*</span></span><select name="natureId" defaultValue=""><option value="">Nature of complaint</option>{(options.issues as Option[]).map((issue) => <option key={issue.id} value={issue.id}>{issue.name}</option>)}</select></label>
          <label className="field span-4"><span className="field-label">Priority</span><select name="priority" defaultValue="NORMAL">{PRIORITIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="field span-12"><span className="field-label">Remarks</span><input name="natureText" /></label>
        </div>
        <p className="book-note">{suggested ? `Suggested later: ${suggested.name}` : "Unassigned until a state head confirms."}</p>
      </section>
      <details className="book-card filter-more">
        <summary>Optional details</summary>
        <div className="book-grid">
          <label className="field span-4"><span className="field-label">Company</span><select value={companyId} onChange={(event) => setCompanyId(event.target.value)}>{companies.map((company) => <option key={company.id} value={company.id}>{company.shortName}</option>)}</select></label>
          <label className="field span-4"><span className="field-label">Alternate mobile</span><input name="altPhone" inputMode="numeric" maxLength={10} /></label>
          <label className="field span-4"><span className="field-label">Village / block</span><input name="village" value={areaQuery} onChange={async (event) => {
            const value = event.target.value;
            setAreaQuery(value);
            if (!districtId || value.length < 2) return;
            const response = await fetch(`/api/desk/geo?kind=area&districtId=${districtId}&q=${encodeURIComponent(value)}`);
            if (response.ok) setAreaHits((await response.json()).rows ?? []);
          }} />
            {areaHits.map((hit) => <button type="button" key={hit.id} className="chip" onClick={() => { setAreaId(hit.id); setAreaQuery(hit.label); setAreaHits([]); }}>{hit.label}</button>)}
          </label>
          <label className="field span-4"><span className="field-label">Schedule date</span><input name="scheduleDate" placeholder="dd/mm/yyyy" inputMode="numeric" /></label>
          <label className="field span-4"><span className="field-label">Source</span><select name="source" defaultValue="CALL">{SOURCES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="field span-4"><span className="field-label">Scheme</span><input name="schemeName" /></label>
          <label className="field span-4"><span className="field-label">Sub-type</span><input name="subType" /></label>
          <label className="field span-4"><span className="field-label">Product name</span><input name="productDetails" /></label>
        </div>
      </details>
      {error && <div className="banner bad">{error}</div>}
      <div className="book-actions">
        <button type="button" className="btn line" onClick={() => window.location.reload()}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Booking…" : "Save"}</button>
      </div>
    </form>
  );
}
