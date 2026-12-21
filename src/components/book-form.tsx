"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { showToast } from "@/components/toast";
import { PORTALS } from "@/lib/portal";
import { DEFAULT_PORTAL_RULES, ruleFor } from "@/lib/portal-penalty";
import { SERIAL_UNAVAILABLE_REASONS } from "@/lib/quality";
import { classifyLookup, parseIntakeMessage } from "@/lib/intake-parser";
import { ageDays, formatDay } from "@/lib/time";
import { labelOf, STATUSES, statusClass } from "@/lib/labels";
import {
  BOOK_CALL_TYPES,
  canAssignOnDesk,
  canUseWhatsApp,
  hpFromProductName,
  isOtherIssue,
  issuesForCallType,
  serialRequiredFor,
  tidyCode,
  tidyMobileInput,
} from "@/lib/book-hygiene";

type Option = {
  id: string;
  name: string;
  stateId?: string;
  districtId?: string;
  companyId?: string;
  categoryId?: string | null;
  code?: string;
  companyCode?: string;
  type?: string;
  shortName?: string;
  hpLabel?: string;
  headLabel?: string;
  warrantyMonths?: number | null;
};
type PlaceHit = { stateId: string; districtId: string; state: string; district: string; taluka?: string; offices?: string[] };
type OpenComplaint = {
  id?: string;
  ticketNo: string;
  status: string;
  natureText?: string | null;
  bookDate: string;
  assignedName?: string | null;
  technician?: string | null;
  problem?: string | null;
};

const CLAIM_DOCS = ["FIR copy", "Surveyor report", "Invoice / bill", "Site photos"] as const;

export function BookForm({ options, scope }: { options: Record<string, any>; scope: string }) {
  const router = useRouter();
  const lookupRef = useRef<HTMLInputElement | null>(null);
  const companies: Option[] = options.companies;
  const role = String(options.role ?? "");
  const canAssign = canAssignOnDesk(role);
  const whatsappOk = canUseWhatsApp(role);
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
  const oswalBrandId = (options.brands as Option[]).find((row) => row.companyId === (scope !== "all" ? scope : companies[0]?.id) && row.name.toLowerCase() === "oswal")?.id ?? "";
  const [brandId, setBrandId] = useState(oswalBrandId);
  const [purchaseDate, setPurchaseDate] = useState("");
  const [natureId, setNatureId] = useState("");
  const [remarks, setRemarks] = useState("");
  const [address, setAddress] = useState("");
  const [village, setVillage] = useState("");
  const [villageCustom, setVillageCustom] = useState(false);
  const [saralId, setSaralId] = useState("");
  const [lookup, setLookup] = useState("");
  const [pinHint, setPinHint] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinNote, setPinNote] = useState("");
  const [pinPlace, setPinPlace] = useState<PlaceHit | null>(null);
  const [suggestionsForDistrict, setSuggestionsForDistrict] = useState<string[]>([]);
  const [warning, setWarning] = useState<any>(null);
  const [ack, setAck] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [serialUnavailable, setSerialUnavailable] = useState(false);
  const [serialReason, setSerialReason] = useState("STICKER_MISSING");
  const [warranty, setWarranty] = useState("");
  const [history, setHistory] = useState<null | { customerId: string; name: string; complaints: { ticketNo: string; status: string; bookDate: string; technician: string | null; problem?: string | null; serialNo?: string | null; resolution?: string | null }[] }>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [openComplaints, setOpenComplaints] = useState<OpenComplaint[]>([]);
  const [followTicket, setFollowTicket] = useState("");
  const [followNote, setFollowNote] = useState("");
  const [followMessage, setFollowMessage] = useState("");
  const [extraPlaces, setExtraPlaces] = useState<Option[]>([]);
  const [parserOpen, setParserOpen] = useState(false);
  const [parserText, setParserText] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [ticketNo, setTicketNo] = useState("");
  const [engineerId, setEngineerId] = useState("");
  const [msedclConsumerNo, setMsedclConsumerNo] = useState("");
  const [msedclSubdivision, setMsedclSubdivision] = useState("");
  const [msedclVideoNoted, setMsedclVideoNoted] = useState(false);
  const [insuranceFirNo, setInsuranceFirNo] = useState("");
  const [surveyorName, setSurveyorName] = useState("");
  const [surveyorStatus, setSurveyorStatus] = useState("");
  const [claimDocs, setClaimDocs] = useState<string[]>([]);
  const [borewellReady, setBorewellReady] = useState(false);
  const [civilWorkDone, setCivilWorkDone] = useState(false);

  const districts = [...(options.districts as Option[]), ...extraPlaces.filter((row) => row.stateId)].filter((row) => !stateId || row.stateId === stateId);
  const states = [...(options.states as Option[]), ...extraPlaces.filter((row) => !row.stateId)];
  const categories: Option[] = options.categories ?? [];
  const products = (options.products as Option[]).filter((row) => !categoryId || row.categoryId === categoryId);
  const brands = (options.brands as Option[]).filter((row) => row.companyId === companyId);
  const engineers: Option[] = options.engineers ?? [];
  const issues = issuesForCallType((options.issues as Option[]) ?? [], callType);
  const selectedIssue = issues.find((row) => row.id === natureId) ?? ((options.issues as Option[]) ?? []).find((row) => row.id === natureId);
  const selectedProduct = (options.products as Option[]).find((row) => row.id === productId);
  const hpLabel = selectedProduct?.hpLabel || hpFromProductName(selectedProduct?.name);
  const headLabel = selectedProduct?.headLabel || "";
  const stateName = states.find((row) => row.id === stateId)?.name ?? pinPlace?.state ?? "";
  const districtName = districts.find((row) => row.id === districtId)?.name ?? pinPlace?.district ?? "";
  const sla = ruleFor(DEFAULT_PORTAL_RULES, portal, stateName);
  const slaDate = sla ? new Date(Date.now() + sla.slaDays * 86400000) : null;
  const recentCount = (history?.complaints ?? []).filter((row) => Date.now() - new Date(row.bookDate).getTime() <= 90 * 86400000).length;
  const pastComplaints = (history?.complaints ?? []).filter((row) => !["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"].includes(row.status));
  const lastPast = pastComplaints[0];
  const offices = pinPlace?.offices ?? [];
  const portalRequired = Boolean(portal);
  const serialNeeded = serialRequiredFor(callType);
  const remarksNeeded = isOtherIssue(selectedIssue?.name);
  const filled = [
    phone.length === 10,
    customerName.trim().length >= 2,
    Boolean(stateId),
    Boolean(districtId),
    Boolean(categoryId || productId),
    Boolean(callType),
    Boolean(natureId),
  ].filter(Boolean).length;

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
      setOpenComplaints(body.openComplaints ?? []);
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
    if (natureId && !issues.some((row) => row.id === natureId)) setNatureId("");
  }, [callType, natureId, issues]);

  async function applyPincode(value: string) {
    const code = value.replace(/\D/g, "").slice(0, 6);
    setPincode(code);
    setPinNote("");
    setPinError("");
    if (!/^[1-9]\d{5}$/.test(code)) {
      setPinHint("");
      setPinPlace(null);
      return;
    }
    const response = await fetch(`/api/desk/pincode?code=${code}`);
    const hit = await response.json();
    if (!response.ok) {
      setPinHint("");
      setPinError(hit.error ?? "Pincode not found");
      setPinPlace(null);
      return;
    }
    setExtraPlaces((current) => [...current.filter((row) => row.id !== hit.stateId && row.id !== hit.districtId), { id: hit.stateId, name: hit.state }, { id: hit.districtId, name: hit.district, stateId: hit.stateId }]);
    setStateId(hit.stateId);
    setDistrictId(hit.districtId);
    setVillage(hit.offices?.[0] || hit.taluka || "");
    setVillageCustom(false);
    setPinPlace(hit);
    setPinHint(`${hit.district}, ${hit.state}${hit.taluka ? ` · ${hit.taluka}` : ""}`);
  }

  async function changeState(next: string) {
    setStateId(next);
    setDistrictId("");
    if (pincode) {
      setPincode("");
      setPinHint("");
      setPinError("");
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
      setPinError("");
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
    else if (parsed.kind === "serial") setSerial(tidyCode(parsed.value));
    else { setPortalNo(tidyCode(parsed.value)); setSaralId(tidyCode(parsed.value)); }
  }

  function applyParser() {
    const parsed = parseIntakeMessage(parserText);
    if (parsed.phone) setPhone(tidyMobileInput(parsed.phone));
    if (parsed.customerName) setCustomerName(parsed.customerName);
    if (parsed.serialNo) setSerial(tidyCode(parsed.serialNo));
    if (parsed.portalNo) setPortalNo(tidyCode(parsed.portalNo));
    if (parsed.saralId) setSaralId(tidyCode(parsed.saralId));
    if (parsed.pincode) void applyPincode(parsed.pincode);
    setParserOpen(false);
  }

  function chooseCategory(next: string) {
    setCategoryId(next);
    const current = (options.products as Option[]).find((row) => row.id === productId);
    if (current && next && current.categoryId !== next) setProductId("");
  }

  function chooseProduct(next: string) {
    setProductId(next);
    const product = (options.products as Option[]).find((row) => row.id === next);
    if (product?.categoryId) setCategoryId(product.categoryId);
    if (product?.warrantyMonths) setWarranty(`${product.warrantyMonths} months default warranty`);
    else if (product && !warranty) setWarranty("Warranty checked from serial when available");
  }

  function changeCallType(next: string) {
    setCallType(next);
    const allowed = issuesForCallType((options.issues as Option[]) ?? [], next);
    if (natureId && !allowed.some((row) => row.id === natureId)) setNatureId("");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const mobile = tidyMobileInput(phone);
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setPending(false);
      setError("Enter a 10-digit Indian mobile");
      return;
    }
    if (customerName.trim().length < 2) {
      setPending(false);
      setError("Enter the customer name");
      return;
    }
    if (!stateId || !districtId) {
      setPending(false);
      setError("Choose the State and District");
      return;
    }
    if (!categoryId && !productId) {
      setPending(false);
      setError("Choose a product category or pump");
      return;
    }
    if (!natureId) {
      setPending(false);
      setError("Choose the issue or fault");
      return;
    }
    if (portalRequired && !tidyCode(portalNo) && !tidyCode(saralId)) {
      setPending(false);
      setError("Enter the portal ticket number or Saral ID");
      return;
    }
    if (serialNeeded && !serialUnavailable && !tidyCode(serial)) {
      setPending(false);
      setError("Enter the serial, or tick Serial not available and choose a reason");
      return;
    }
    if (serialNeeded && serialUnavailable && !serialReason) {
      setPending(false);
      setError("Choose why the serial is not available");
      return;
    }
    if (remarksNeeded && !remarks.trim()) {
      setPending(false);
      setError("Add remarks when the issue is Other");
      return;
    }
    const response = await fetch("/api/desk/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId,
        customerName,
        phone: mobile,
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
        engineerId: canAssign ? engineerId || null : null,
        assignMode: canAssign && engineerId ? "manual" : "none",
        acknowledgeDuplicate: ack,
        duplicateOverrideReason: overrideReason,
        serialUnavailable,
        serialUnavailableReason: serialUnavailable ? serialReason : null,
        serialNo: serialUnavailable ? "" : tidyCode(serial),
        priority: "NORMAL",
        natureId,
        natureText: selectedIssue?.name ?? null,
        remarks: remarks || null,
        portal: portal || null,
        portalNo: tidyCode(portalNo) || null,
        saralId: tidyCode(saralId) || null,
        schemeName: village || null,
        msedclConsumerNo: portal === "MSEDCL" ? tidyCode(msedclConsumerNo) || null : null,
        msedclSubdivision: portal === "MSEDCL" ? msedclSubdivision.trim() || null : null,
        msedclVideoNoted: portal === "MSEDCL" ? msedclVideoNoted : false,
        insuranceFirNo: callType === "INSURANCE" ? tidyCode(insuranceFirNo) || null : null,
        surveyorName: callType === "INSURANCE" ? surveyorName.trim() || null : null,
        surveyorStatus: callType === "INSURANCE" ? surveyorStatus || null : null,
        claimDocs: callType === "INSURANCE" ? claimDocs.join(", ") || null : null,
        borewellReady: callType === "INSTALLATION" ? borewellReady : false,
        civilWorkDone: callType === "INSTALLATION" ? civilWorkDone : false,
      }),
    });
    const body = await response.json().catch(() => ({ error: "Could not save, please retry" }));
    setPending(false);
    if (response.status === 409) {
      setWarning({ reason: body.reason, open: body.duplicates ?? [] });
      setOpenComplaints((body.duplicates ?? []).map((row: { ticketNo: string; status: string }) => ({ ticketNo: row.ticketNo, status: row.status, bookDate: new Date().toISOString() })));
      setError(body.reason ?? body.error);
      return;
    }
    if (!response.ok) {
      setError(body.error ?? "Could not book");
      showToast(body.error ?? "Could not book");
      return;
    }
    setTicketNo(body.ticketNo);
    router.refresh();
  }

  async function saveFollowUp(ticket: string) {
    const note = followNote.trim();
    if (!note) {
      setFollowMessage("Write a follow-up note before saving");
      return;
    }
    const response = await fetch(`/api/desk/complaints/${encodeURIComponent(ticket)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "note", note }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setFollowMessage(body.error ?? "Could not add the follow-up note");
      showToast(body.error ?? "Could not add the follow-up note");
      return;
    }
    const confirmation = `Follow-up note added to ${ticket}`;
    setFollowMessage(confirmation);
    showToast(confirmation);
    setFollowNote("");
  }

  function bookAnother() {
    setTicketNo("");
    setSerial("");
    setRemarks("");
    setNatureId("");
    setPortalNo("");
    setWarning(null);
    setAck(false);
    setOpenComplaints([]);
    setFollowTicket("");
    setFollowNote("");
    setFollowMessage("");
    setBrandId(oswalBrandId);
  }

  return (
    <div className="book-workspace">
      <div className="book-intake">
        <input ref={lookupRef} aria-label="Universal lookup" value={lookup} onChange={(event) => setLookup(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void runLookup(); } }} placeholder="Mobile, serial no., Saral ID, or portal ticket" />
        <button type="button" className="btn" onClick={() => void runLookup()}>Fill Customer &amp; Pump</button>
        {whatsappOk && <button type="button" className="btn line" onClick={() => setParserOpen(true)}>Paste WhatsApp / Email</button>}
      </div>
      {pastComplaints.length > 0 && lastPast && (
        <section className="customer-360-banner" aria-label="Customer 360 history">
          <span>Customer 360° · {pastComplaints.length} past complaint{pastComplaints.length === 1 ? "" : "s"} · Last: {lastPast.ticketNo} ({labelOf(STATUSES, lastPast.status)} · {lastPast.problem || "Issue not recorded"})</span>
          <button type="button" className="btn line" onClick={() => setHistoryOpen(true)}>View 360°</button>
        </section>
      )}
      {openComplaints.length > 0 && (
        <section className="open-complaint-banner" role="alert" aria-label="Open complaint already exists">
          <h2>Open complaint already on file</h2>
          {openComplaints.map((row) => (
            <OpenComplaintCard
              key={row.ticketNo}
              row={row}
              followTicket={followTicket}
              followNote={followNote}
              followMessage={followMessage}
              onFollow={() => { setFollowTicket(row.ticketNo); setFollowNote(""); setFollowMessage(""); }}
              onNote={setFollowNote}
              onSave={() => void saveFollowUp(row.ticketNo)}
            />
          ))}
        </section>
      )}
      {ticketNo && (
        <section className="book-success">
          <div>
            <b className="mono">{ticketNo}</b>
            <span>{sla && slaDate ? `${portal || "Portal"} · ${sla.slaDays * 24}-hr SLA · ₹${sla.penaltyPerDay}/day penalty after ${formatDay(slaDate)}` : "Read this ticket ID back to the caller"}</span>
          </div>
          <button type="button" className="btn line" onClick={() => void navigator.clipboard.writeText(ticketNo)}>Copy Ticket ID</button>
          {whatsappOk && <a className="btn line" href={`https://wa.me/91${phone}?text=${encodeURIComponent(`Oswal: complaint ${ticketNo} is registered.`)}`}>Send WhatsApp Update</a>}
          <a className="btn" href={`/complaints/${ticketNo}`}>{whatsappOk ? "Open Ticket" : "View Ticket"}</a>
          <button type="button" className="btn line" onClick={bookAnother}>Book Another</button>
        </section>
      )}
      <form id="book-complaint-form" className="book-layout" onSubmit={(event) => void onSubmit(event)}>
        <div className="book-main">
          <section className="book-card">
            <header className="book-card-head"><span>1</span><div><h2>Customer &amp; Location</h2><p>Mobile, name, and the India Post pincode.</p></div></header>
            <div className="book-grid">
              <label className="field span-4"><span className="field-label">Mobile *</span><input aria-label="Mobile" inputMode="tel" value={phone} onChange={(event) => setPhone(tidyMobileInput(event.target.value))} onPaste={(event) => { event.preventDefault(); setPhone(tidyMobileInput(event.clipboardData.getData("text"))); }} required /></label>
              <label className="field span-8"><span className="field-label">Customer name *</span><input aria-label="Customer name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} required /></label>
              <label className="field span-4"><span className="field-label">Pincode</span><input aria-label="Pincode" className={pinError ? "pin-bad" : ""} inputMode="numeric" maxLength={6} value={pincode} onChange={(event) => void applyPincode(event.target.value)} />{pinHint && <span className="pill good">{pinHint}</span>}{pinError && <span className="pill bad">{pinError}</span>}{pinNote && <span className="muted">{pinNote}</span>}</label>
              <label className="field span-4"><span className="field-label">State *</span><select aria-label="State" value={stateId} onChange={(event) => void changeState(event.target.value)} required><option value="">State</option>{states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">District *</span><select aria-label="District" value={districtId} onChange={(event) => void changeDistrict(event.target.value)} required><option value="">District</option>{districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}</select></label>
              <label className="field span-6"><span className="field-label">Village / post office</span>
                {offices.length > 1 && !villageCustom ? (
                  <select aria-label="Post office" value={offices.includes(village) ? village : ""} onChange={(event) => { if (event.target.value === "__custom") { setVillageCustom(true); setVillage(""); } else setVillage(event.target.value); }}>
                    <option value="">Choose post office</option>
                    {offices.map((office) => <option key={office} value={office}>{office}</option>)}
                    <option value="__custom">Other village</option>
                  </select>
                ) : (
                  <input aria-label="Village or post office" value={village} onChange={(event) => setVillage(event.target.value)} />
                )}
              </label>
              <label className="field span-6"><span className="field-label">Address</span><input value={address} onChange={(event) => setAddress(event.target.value)} /></label>
              {suggestionsForDistrict.length > 0 && <p className="span-12 muted">Valid pincodes: {suggestionsForDistrict.map((code) => <button type="button" key={code} className="chip" onClick={() => void applyPincode(code)}>{code}</button>)}</p>}
            </div>
            <details className="filter-more"><summary>Optional details</summary><label className="field"><span className="field-label">Company</span><select value={companyId} onChange={(event) => {
              const next = event.target.value;
              setCompanyId(next);
              const nextOswal = (options.brands as Option[]).find((row) => row.companyId === next && row.name.toLowerCase() === "oswal")?.id ?? "";
              setBrandId(nextOswal);
            }}>{companies.map((company) => <option key={company.id} value={company.id}>{company.shortName}</option>)}</select></label></details>
          </section>
          <section className="book-card">
            <header className="book-card-head"><span>2</span><div><h2>Product &amp; Govt Portal</h2><p>Category, serial, warranty, and the portal ticket.</p></div></header>
            <div className="book-grid">
              <label className="field span-4"><span className="field-label">Product category *</span><select aria-label="Product category" value={categoryId} onChange={(event) => chooseCategory(event.target.value)}><option value="">Category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">Product / model</span><select aria-label="Product" value={productId} onChange={(event) => chooseProduct(event.target.value)}><option value="">Product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">Brand</span><select aria-label="Brand" value={brandId} onChange={(event) => setBrandId(event.target.value)}><option value="">Brand</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">HP / capacity</span><input aria-label="HP or capacity" value={hpLabel} readOnly /></label>
              <label className="field span-4"><span className="field-label">Head</span><input aria-label="Head" value={headLabel} readOnly /></label>
              <label className="field span-4"><span className="field-label">Warranty</span><input aria-label="Warranty" value={warranty} readOnly /></label>
              <label className="field span-6"><span className="field-label">Serial number{serialNeeded ? " *" : ""}</span><input aria-label="Serial number" value={serial} onChange={(event) => setSerial(event.target.value.toUpperCase())} onBlur={() => setSerial(tidyCode(serial))} disabled={serialUnavailable} /></label>
              <label className="field span-6"><span className="field-label">Purchase date</span><input aria-label="Purchase date" type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></label>
              <label className="chip span-12"><input type="checkbox" checked={serialUnavailable} onChange={(event) => setSerialUnavailable(event.target.checked)} /> Serial not available</label>
              {serialUnavailable && <label className="field span-6"><span className="field-label">Serial reason *</span><select aria-label="Serial reason" value={serialReason} onChange={(event) => setSerialReason(event.target.value)}>{SERIAL_UNAVAILABLE_REASONS.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}</select></label>}
              <label className="field span-4"><span className="field-label">Portal</span><select aria-label="Portal" value={portal} onChange={(event) => setPortal(event.target.value)}><option value="">Direct</option>{PORTALS.filter((item) => item.id !== "NONE").map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">Portal ticket no.{portalRequired ? " *" : ""}</span><input aria-label="Portal ticket no." value={portalNo} onChange={(event) => setPortalNo(event.target.value.toUpperCase())} onBlur={() => setPortalNo(tidyCode(portalNo))} /></label>
              <label className="field span-4"><span className="field-label">Saral ID{portalRequired ? " *" : ""}</span><input aria-label="Saral ID" value={saralId} onChange={(event) => setSaralId(event.target.value.toUpperCase())} onBlur={() => setSaralId(tidyCode(saralId))} /></label>
              {portal === "MSEDCL" && (
                <>
                  <label className="field span-6"><span className="field-label">MSEDCL Consumer No.</span><input aria-label="MSEDCL Consumer No." value={msedclConsumerNo} onChange={(event) => setMsedclConsumerNo(event.target.value.toUpperCase())} onBlur={() => setMsedclConsumerNo(tidyCode(msedclConsumerNo))} /></label>
                  <label className="field span-6"><span className="field-label">Subdivision</span><input aria-label="Subdivision" value={msedclSubdivision} onChange={(event) => setMsedclSubdivision(event.target.value)} /></label>
                  <label className="chip span-12"><input type="checkbox" checked={msedclVideoNoted} onChange={(event) => setMsedclVideoNoted(event.target.checked)} /> Running-pump site video will be collected before portal closure</label>
                </>
              )}
              {callType === "INSURANCE" && (
                <>
                  <label className="field span-4"><span className="field-label">FIR No.</span><input aria-label="FIR No." value={insuranceFirNo} onChange={(event) => setInsuranceFirNo(event.target.value.toUpperCase())} onBlur={() => setInsuranceFirNo(tidyCode(insuranceFirNo))} /></label>
                  <label className="field span-4"><span className="field-label">Surveyor name</span><input aria-label="Surveyor name" value={surveyorName} onChange={(event) => setSurveyorName(event.target.value)} /></label>
                  <label className="field span-4"><span className="field-label">Surveyor status</span><select aria-label="Surveyor status" value={surveyorStatus} onChange={(event) => setSurveyorStatus(event.target.value)}><option value="">Status</option><option>Pending</option><option>Visited</option><option>Report received</option></select></label>
                  <div className="span-12 claim-docs">
                    <span className="field-label">Claim documents checklist</span>
                    {CLAIM_DOCS.map((doc) => <label key={doc} className="chip"><input type="checkbox" checked={claimDocs.includes(doc)} onChange={(event) => setClaimDocs(event.target.checked ? [...claimDocs, doc] : claimDocs.filter((item) => item !== doc))} /> {doc}</label>)}
                  </div>
                </>
              )}
              {callType === "INSTALLATION" && (
                <>
                  <label className="chip span-6"><input type="checkbox" checked={borewellReady} onChange={(event) => setBorewellReady(event.target.checked)} /> Borewell Ready</label>
                  <label className="chip span-6"><input type="checkbox" checked={civilWorkDone} onChange={(event) => setCivilWorkDone(event.target.checked)} /> Civil Work Done</label>
                </>
              )}
            </div>
          </section>
          <section className="book-card">
            <header className="book-card-head"><span>3</span><div><h2>{canAssign ? "Issue, Remarks & Assignment" : "Issue & Remarks"}</h2><p>Type, fault, then remarks.</p></div></header>
            <div className="book-stack">
              <div>
                <span className="field-label">Complaint type *</span>
                <div className="seg-bar" role="radiogroup" aria-label="Complaint type">
                  {BOOK_CALL_TYPES.map((item) => <button type="button" key={item.id} className={callType === item.id ? "on" : ""} onClick={() => changeCallType(item.id)}>{item.label}</button>)}
                </div>
              </div>
              <label className="field"><span className="field-label">Related issue / fault *</span>
                <select aria-label="Issue or fault" value={natureId} onChange={(event) => setNatureId(event.target.value)} required>
                  <option value="">Choose issue</option>
                  {issues.map((issue) => <option key={issue.id} value={issue.id}>{issue.name}</option>)}
                </select>
              </label>
              <div className="fault-chips">{issues.slice(0, 6).map((issue) => <button type="button" key={issue.id} className={`chip ${natureId === issue.id ? "on" : ""}`} onClick={() => setNatureId(issue.id)}>{issue.name}</button>)}</div>
              {canAssign && (
                <label className="field"><span className="field-label">Assign engineer / service centre</span>
                  <select aria-label="Assign engineer or service centre" value={engineerId} onChange={(event) => setEngineerId(event.target.value)}>
                    <option value="">Leave Unassigned</option>
                    {engineers.map((engineer) => <option key={engineer.id} value={engineer.id}>{engineer.name}</option>)}
                  </select>
                </label>
              )}
              <label className="field"><span className="field-label">Remarks{remarksNeeded ? " *" : ""}</span><textarea aria-label="Remarks" rows={4} value={remarks} onChange={(event) => setRemarks(event.target.value)} required={remarksNeeded} /></label>
            </div>
          </section>
        </div>
        <aside className="book-side">
          <section className="book-card live-summary">
            <h2>Live Ticket Summary</h2>
            <p><span className={`pill ${filled === 7 ? "good" : "warn"}`}>{filled}/7 required fields</span> {warranty && <span className="pill info">{warranty}</span>}</p>
            <p>{sla && slaDate ? <span className="pill penalty">{portal} · {sla.slaDays * 24}-hr SLA · ₹{sla.penaltyPerDay}/day after {formatDay(slaDate)}</span> : <span className="muted">Choose a govt portal to see the SLA deadline.</span>}</p>
            <p>{pinHint ? <span className="pill good">{pinHint}</span> : pinError ? <span className="pill bad">{pinError}</span> : <span className="muted">Enter a 6-digit pincode.</span>}</p>
            {recentCount >= 2 && <p><span className="pill warn">{recentCount} complaints in 90 days</span></p>}
            {openComplaints.length > 0 ? (
              <div className="open-complaint-side">
                <p><span className="pill bad">{openComplaints.length} open complaint{openComplaints.length === 1 ? "" : "s"}</span></p>
                {openComplaints.map((row) => (
                  <OpenComplaintCard
                    key={`side-${row.ticketNo}`}
                    row={row}
                    followTicket={followTicket}
                    followNote={followNote}
                    followMessage={followMessage}
                    onFollow={() => { setFollowTicket(row.ticketNo); setFollowNote(""); setFollowMessage(""); }}
                    onNote={setFollowNote}
                    onSave={() => void saveFollowUp(row.ticketNo)}
                  />
                ))}
              </div>
            ) : warning?.reason ? <p>{warning.reason}</p> : <p className="muted">No open duplicate yet.</p>}
            {warning?.reason && <label><input type="checkbox" checked={ack} onChange={(event) => setAck(event.target.checked)} /> Override</label>}
            {warning?.reason && <input value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} placeholder="Reason" />}
            <h3>Past complaints</h3>
            {!history?.complaints.length && <p className="muted">No earlier complaints for this mobile.</p>}
            {history?.complaints.map((row) => {
              const open = ["OPEN", "ASSIGNED", "REASSIGNED", "PENDING"].includes(row.status);
              return (
                <div key={row.ticketNo} className={open ? "past-open" : ""}>
                  <p><a href={`/complaints/${row.ticketNo}`}>{row.ticketNo}</a> · {row.status} · {formatDay(row.bookDate)}</p>
                  {open && (
                    <OpenComplaintCard
                      row={{ ticketNo: row.ticketNo, status: row.status, natureText: row.problem, bookDate: row.bookDate, assignedName: row.technician }}
                      followTicket={followTicket}
                      followNote={followNote}
                      followMessage={followMessage}
                      onFollow={() => { setFollowTicket(row.ticketNo); setFollowNote(""); setFollowMessage(""); }}
                      onNote={setFollowNote}
                      onSave={() => void saveFollowUp(row.ticketNo)}
                    />
                  )}
                </div>
              );
            })}
          </section>
        </aside>
        {error && <div className="banner bad">{error}</div>}
        <div className="book-sticky">
          <span className="muted">Ctrl+Enter logs the complaint</span>
          <button type="button" className="btn line" onClick={() => window.location.reload()}>Cancel</button>
          <button className="btn" disabled={pending}>{pending ? "Logging…" : "Log Complaint"}</button>
        </div>
      </form>
      {historyOpen && (
        <div className="parser-modal" role="dialog" aria-label="Customer 360 history">
          <section className="book-card customer-360-drawer">
            <h2>Customer 360°</h2>
            <p className="muted">{history?.name || customerName || "Customer"} · {phone || "Serial history"}</p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Ticket</th><th>Date</th><th>Status</th><th>Serial</th><th>Fault</th><th>Resolution</th></tr></thead>
                <tbody>
                  {(history?.complaints ?? []).map((row) => (
                    <tr key={row.ticketNo}>
                      <td><a className="mono" href={`/complaints/${row.ticketNo}`} target="_blank" rel="noreferrer">{row.ticketNo}</a></td>
                      <td>{formatDay(row.bookDate)}</td>
                      <td>{labelOf(STATUSES, row.status)}</td>
                      <td>{row.serialNo || "—"}</td>
                      <td>{row.problem || "—"}</td>
                      <td>{row.resolution || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="book-actions">
              {history?.customerId && <a className="btn line" href={`/customers/${history.customerId}`} target="_blank" rel="noreferrer">Open customer page</a>}
              <button type="button" className="btn" onClick={() => setHistoryOpen(false)}>Back to booking</button>
            </div>
          </section>
        </div>
      )}
      {whatsappOk && parserOpen && (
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

function OpenComplaintCard({
  row,
  followTicket,
  followNote,
  followMessage,
  onFollow,
  onNote,
  onSave,
}: {
  row: OpenComplaint;
  followTicket: string;
  followNote: string;
  followMessage: string;
  onFollow: () => void;
  onNote: (value: string) => void;
  onSave: () => void;
}) {
  const booked = new Date(row.bookDate);
  const age = Number.isNaN(booked.getTime()) ? 0 : ageDays(booked);
  const engineer = row.assignedName || row.technician || "Unassigned";
  const issue = row.natureText || row.problem || "Issue not recorded";
  return (
    <article className="open-complaint-card">
      <div className="open-complaint-meta">
        <b className="mono">{row.ticketNo}</b>
        <span className={statusClass(row.status)}>{labelOf(STATUSES, row.status)}</span>
        <span>{issue}</span>
        <span>{formatDay(row.bookDate)} · {age}d</span>
        <span>{engineer}</span>
      </div>
      <div className="open-complaint-actions">
        <button type="button" className="btn" onClick={onFollow}>Add Follow-up Note</button>
        <a className="btn line" href={`/complaints/${row.ticketNo}`}>Open Ticket</a>
      </div>
      {followTicket === row.ticketNo && (
        <div className="follow-up-box">
          <textarea aria-label={`Follow-up note for ${row.ticketNo}`} rows={3} value={followNote} onChange={(event) => onNote(event.target.value)} placeholder="Write the follow-up note" />
          <button type="button" className="btn" onClick={onSave}>Save Follow-up Note</button>
          {followMessage && <p className="follow-up-confirm">{followMessage}</p>}
        </div>
      )}
    </article>
  );
}
