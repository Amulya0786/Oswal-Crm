"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { showToast } from "@/components/toast";
import { PORTALS } from "@/lib/portal";
import { DEFAULT_PORTAL_RULES, ruleFor } from "@/lib/portal-penalty";
import { SERIAL_UNAVAILABLE_REASONS } from "@/lib/quality";
import { ageDays, formatDay, yyMMdd } from "@/lib/time";
import { labelOf, STATUSES, statusClass } from "@/lib/labels";
import {
  BOOK_CALL_TYPES,
  bookCardChecks,
  canUseWhatsApp,
  companyForCategory,
  hpFromProductName,
  isOtherIssue,
  issuesForCallType,
  productFitsCategory,
  productsForBooking,
  serialConflictBanner,
  serialRequiredFor,
  shouldSuggestDistrictPincodes,
  tidyCode,
  tidyMobileInput,
} from "@/lib/book-hygiene";
import { BOOKING_BLOCKED_MESSAGE, SERIAL_BLOCKED_MESSAGE, bookingUiGate, complaintIsClosed } from "@/lib/open-mobile";
import { validateSerial } from "@/lib/quality";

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

type HistoryComplaint = { ticketNo: string; status: string; bookDate: string; technician: string | null; problem?: string | null; serialNo?: string | null; resolution?: string | null };
type BookSeed = {
  openComplaints?: OpenComplaint[];
  warning?: { reason?: string } | null;
  history?: { customerId: string; name: string; complaints: HistoryComplaint[] } | null;
};

export function BookForm({ options, scope, seed }: { options: Record<string, any>; scope: string; seed?: BookSeed }) {
  const router = useRouter();
  const mobileRef = useRef<HTMLInputElement | null>(null);
  const bookingBlockedRef = useRef(false);
  const companies: Option[] = options.companies;
  const role = String(options.role ?? "");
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
  const [pinHint, setPinHint] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinNote, setPinNote] = useState("");
  const [pinPlace, setPinPlace] = useState<PlaceHit | null>(null);
  const [suggestionsForDistrict, setSuggestionsForDistrict] = useState<string[]>([]);
  const [warning, setWarning] = useState<any>(seed?.warning ?? null);
  const [ack, setAck] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [serialUnavailable, setSerialUnavailable] = useState(false);
  const [serialReason, setSerialReason] = useState("STICKER_MISSING");
  const [warranty, setWarranty] = useState("");
  const [hpLabel, setHpLabel] = useState("");
  const [headLabel, setHeadLabel] = useState("");
  const [history, setHistory] = useState<null | { customerId: string; name: string; complaints: HistoryComplaint[] }>(seed?.history ?? null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [openComplaints, setOpenComplaints] = useState<OpenComplaint[]>(seed?.openComplaints ?? []);
  const [followTicket, setFollowTicket] = useState("");
  const [followNote, setFollowNote] = useState("");
  const [followMessage, setFollowMessage] = useState("");
  const [extraPlaces, setExtraPlaces] = useState<Option[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [ticketNo, setTicketNo] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastBooked, setLastBooked] = useState("");
  const [copied, setCopied] = useState(false);
  const [booked, setBooked] = useState<null | { ticketNo: string; customerName: string; phone: string; place: string; slaLine: string }>(null);
  const [msedclConsumerNo, setMsedclConsumerNo] = useState("");
  const [msedclSubdivision, setMsedclSubdivision] = useState("");
  const [msedclVideoNoted, setMsedclVideoNoted] = useState(false);
  const [insuranceFirNo, setInsuranceFirNo] = useState("");
  const [surveyorName, setSurveyorName] = useState("");
  const [surveyorStatus, setSurveyorStatus] = useState("");
  const [claimDocs, setClaimDocs] = useState<string[]>([]);
  const [borewellReady, setBorewellReady] = useState(false);
  const [civilWorkDone, setCivilWorkDone] = useState(false);
  const [faultQuery, setFaultQuery] = useState("");
  const [companyNote, setCompanyNote] = useState("");
  const [serialBlock, setSerialBlock] = useState("");

  const districts = stateId
    ? [...(options.districts as Option[]), ...extraPlaces.filter((row) => row.stateId)].filter((row) => row.stateId === stateId)
    : [];
  const states = [...(options.states as Option[]), ...extraPlaces.filter((row) => !row.stateId)];
  const categories: Option[] = options.categories ?? [];
  const selectedCategory = categories.find((row) => row.id === categoryId);
  const products = productsForBooking(options.products as Option[], selectedCategory, companyId);
  const serialCheck = serialUnavailable || !serial.trim() ? null : validateSerial(serial);
  const serialProblem = serialCheck && !serialCheck.ok ? serialCheck.reason : "";
  const brands = (options.brands as Option[]).filter((row) => row.companyId === companyId);
  const issues = issuesForCallType((options.issues as Option[]) ?? [], callType, faultQuery);
  const selectedIssue = issues.find((row) => row.id === natureId) ?? ((options.issues as Option[]) ?? []).find((row) => row.id === natureId);
  const selectedProduct = (options.products as Option[]).find((row) => row.id === productId);
  const stateName = states.find((row) => row.id === stateId)?.name ?? pinPlace?.state ?? "";
  const districtName = districts.find((row) => row.id === districtId)?.name ?? pinPlace?.district ?? "";
  const sla = ruleFor(DEFAULT_PORTAL_RULES, portal, stateName);
  const slaDate = sla ? new Date(Date.now() + sla.slaDays * 86400000) : null;
  const recentCount = (history?.complaints ?? []).filter((row) => Date.now() - new Date(row.bookDate).getTime() <= 90 * 86400000).length;
  const pastComplaints = (history?.complaints ?? []).filter((row) => complaintIsClosed(row.status));
  const liveOpen = mergeOpenComplaints(openComplaints, history?.complaints ?? []);
  const gate = bookingUiGate(liveOpen.length, (warning?.open?.length ?? 0) > 0 ? warning?.reason : null);
  bookingBlockedRef.current = gate.blocked;
  const lastPast = pastComplaints[0];
  const offices = pinPlace?.offices ?? [];
  const remarksNeeded = isOtherIssue(selectedIssue?.name);
  const checks = bookCardChecks({
    phone,
    customerName,
    stateId,
    districtId,
    categoryId,
    productId,
    callType,
    natureId,
    serial,
    serialUnavailable,
    serialReason,
    portal,
    portalNo,
    saralId,
    remarks,
    remarksNeeded,
  });
  const serialNeeded = checks.serialNeeded;
  const filled = checks.filled;
  const brandName = brands.find((row) => row.id === brandId)?.name || "Oswal";
  const categoryName = categories.find((row) => row.id === categoryId)?.name ?? "";
  const callTypeLabel = BOOK_CALL_TYPES.find((item) => item.id === callType)?.label ?? callType;
  const ticketPreview = `OPL-${yyMMdd(new Date())}-XXX`;
  const openWarning = (warning?.open?.length ?? 0) > 0 ? warning?.reason : null;
  const readyToBook = checks.ready
    && !gate.blocked
    && (!openWarning || ack || !gate.showOverride);
  const mobileOk = checks.mobileOk;
  const nameOk = checks.nameOk;
  const serialOk = checks.serialOk;
  const card1Left = checks.card1Left;
  const card2Left = checks.card2Left;
  const card3Left = checks.card3Left;
  const portalRequired = checks.portalRequired;
  const fieldTone = (ok: boolean, bad = false) => bad ? "req-bad" : ok ? "req-ok" : "req-empty";

  useEffect(() => { mobileRef.current?.focus(); }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        if (bookingBlockedRef.current) return;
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
    if (natureId && !issues.some((row) => row.id === natureId) && !faultQuery) setNatureId("");
  }, [callType, natureId, issues, faultQuery]);

  useEffect(() => {
    if (!shouldSuggestDistrictPincodes(stateId, districtId, pincode)) {
      setSuggestionsForDistrict([]);
      return;
    }
    const stateName = states.find((row) => row.id === stateId)?.name ?? "";
    const districtName = districts.find((row) => row.id === districtId)?.name ?? "";
    if (!stateName || !districtName) return;
    let cancelled = false;
    void fetch(`/api/desk/pincode?state=${encodeURIComponent(stateName)}&district=${encodeURIComponent(districtName)}`).then(async (response) => {
      if (!response.ok || cancelled) return;
      const body = await response.json();
      if (!cancelled) setSuggestionsForDistrict((body.rows ?? []).slice(0, 8).map((item: { code: string }) => item.code));
    });
    return () => { cancelled = true; };
  }, [stateId, districtId, pincode]);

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

  function syncCompanyForCategory(nextCategoryId: string) {
    const category = categories.find((row) => row.id === nextCategoryId);
    const match = companyForCategory(category, companies);
    if (!match || match.id === companyId) {
      setCompanyNote("");
      return;
    }
    setCompanyId(match.id);
    const nextOswal = (options.brands as Option[]).find((row) => row.companyId === match.id && row.name.toLowerCase() === "oswal")?.id ?? "";
    setBrandId(nextOswal);
    setCompanyNote(`Company set to ${match.shortName || match.name} for ${category?.name}`);
  }

  function chooseCategory(next: string) {
    setCategoryId(next);
    const current = (options.products as Option[]).find((row) => row.id === productId);
    if (current && next && !productFitsCategory(current, categories.find((row) => row.id === next))) setProductId("");
    syncCompanyForCategory(next);
  }

  function chooseProduct(next: string) {
    setProductId(next);
    const product = (options.products as Option[]).find((row) => row.id === next);
    const jobCategory = ["installation", "insurance", "mobile application"].includes((selectedCategory?.name ?? "").trim().toLowerCase());
    if (product?.categoryId && !jobCategory) setCategoryId(product.categoryId);
    if (!jobCategory && product?.companyId && product.companyId !== companyId) {
      const match = companies.find((row) => row.id === product.companyId);
      if (match) {
        setCompanyId(match.id);
        setCompanyNote(`Company set to ${match.shortName || match.name} for ${product.name}`);
      }
    }
    if (product) {
      setHpLabel(product.hpLabel || hpFromProductName(product.name) || "");
      setHeadLabel(product.headLabel || "");
      if (product.warrantyMonths) setWarranty(`${product.warrantyMonths} months default warranty`);
      else if (!warranty) setWarranty("Warranty checked from serial when available");
    }
  }

  function changeCallType(next: string) {
    setCallType(next);
    const allowed = issuesForCallType((options.issues as Option[]) ?? [], next);
    if (natureId && !allowed.some((row) => row.id === natureId)) setNatureId("");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (bookingBlockedRef.current) {
      setError(BOOKING_BLOCKED_MESSAGE);
      return;
    }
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
    if (!categoryId || !productId) {
      setPending(false);
      setError("Choose the product category and model");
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
    if (serialNeeded && !serialUnavailable) {
      const checked = validateSerial(serial);
      if (!checked.ok) {
        setPending(false);
        setError(checked.reason);
        return;
      }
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
        address: [address.trim(), village.trim()].filter(Boolean).join(", ") || null,
        stateId,
        districtId,
        pincode,
        callType,
        categoryId: categoryId || null,
        productId: productId || null,
        capacityLabel: hpLabel.trim() || null,
        headLabel: headLabel.trim() || null,
        warrantyLabel: warranty.trim() || null,
        brandId: brandId || null,
        purchaseDate: purchaseDate || null,
        source: "CALL",
        engineerId: null,
        assignMode: "none",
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
        schemeName: null,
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
      const serialBanner = serialConflictBanner(body.reason ?? body.error, body.duplicates ?? []);
      const serialConflict = /serial number/i.test(serialBanner);
      setSerialBlock(serialConflict ? serialBanner : "");
      setWarning({ reason: serialConflict ? serialBanner : body.reason, open: serialConflict ? [] : (body.duplicates ?? []) });
      if (!serialConflict) {
        setOpenComplaints((body.duplicates ?? []).map((row: { ticketNo: string; status: string }) => ({ ticketNo: row.ticketNo, status: row.status, bookDate: new Date().toISOString() })));
      }
      setError(serialConflict ? serialBanner : (body.reason ?? body.error));
      return;
    }
    if (!response.ok) {
      setError(body.error ?? "Could not book");
      showToast(body.error ?? "Could not book");
      return;
    }
    const slaLine = sla && slaDate
      ? `${portal || "Portal"} · ${sla.slaDays * 24}-hr SLA · due ${formatDay(slaDate)}`
      : "Direct / Unassigned";
    setTicketNo(body.ticketNo);
    setBooked({
      ticketNo: body.ticketNo,
      customerName,
      phone,
      place: [districtName, stateName].filter(Boolean).join(" / ") || "Location not set",
      slaLine,
    });
    setCopied(false);
    setConfirmOpen(true);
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
    if (ticketNo) setLastBooked(ticketNo);
    setConfirmOpen(false);
    setTicketNo("");
    setPhone("");
    setCustomerName("");
    setPincode("");
    setStateId("");
    setDistrictId("");
    setVillage("");
    setAddress("");
    setCategoryId("");
    setProductId("");
    setHpLabel("");
    setHeadLabel("");
    setSerial("");
    setSerialUnavailable(false);
    setPurchaseDate("");
    setWarranty("");
    setRemarks("");
    setNatureId("");
    setCallType("BREAKDOWN");
    setPortal("");
    setPortalNo("");
    setSaralId("");
    setPinHint("");
    setPinError("");
    setPinNote("");
    setPinPlace(null);
    setWarning(null);
    setAck(false);
    setOverrideReason("");
    setHistory(null);
    setOpenComplaints([]);
    setFollowTicket("");
    setFollowNote("");
    setFollowMessage("");
    setMsedclConsumerNo("");
    setMsedclSubdivision("");
    setMsedclVideoNoted(false);
    setInsuranceFirNo("");
    setSurveyorName("");
    setSurveyorStatus("");
    setClaimDocs([]);
    setBorewellReady(false);
    setCivilWorkDone(false);
    setError("");
    setBrandId(oswalBrandId);
    window.setTimeout(() => mobileRef.current?.focus(), 0);
  }

  return (
    <div className="book-workspace">
      {pastComplaints.length > 0 && lastPast && (
        <section className="customer-360-banner" aria-label="Customer 360 history">
          <span>Customer 360° · {pastComplaints.length} past complaint{pastComplaints.length === 1 ? "" : "s"} · Last: {lastPast.ticketNo} ({labelOf(STATUSES, lastPast.status)} · {lastPast.problem || "Issue not recorded"})</span>
          <button type="button" className="btn line" onClick={() => setHistoryOpen(true)}>View 360°</button>
        </section>
      )}
      {serialBlock && (
        <section className="open-complaint-banner" role="alert" aria-label="Open serial complaint already exists">
          <h2>{serialBlock || SERIAL_BLOCKED_MESSAGE}</h2>
        </section>
      )}
      {liveOpen.length > 0 && !serialBlock && (
        <section className="open-complaint-banner" role="alert" aria-label="Open complaint already exists">
          <h2>Open complaint already on file</h2>
          {liveOpen.map((row) => (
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
      {lastBooked && !confirmOpen && (
        <a className="last-booked-pill" href={`/complaints/${lastBooked}`}>Last Booked: {lastBooked} · View</a>
      )}
      <form id="book-complaint-form" className="book-layout" onSubmit={(event) => void onSubmit(event)}>
        <div className="book-main">
          <section className={`book-card ${card1Left ? "card-pending" : "card-ready"}`}>
            <header className="book-card-head"><span>1</span><div><h2>Customer &amp; Location</h2><p>Mobile, name, and the India Post pincode.</p></div><SectionStatus left={card1Left} /></header>
            <div className="book-grid">
              <label className="field span-4"><span className="field-label req-label">Mobile <i className="req-star">*</i></span><input ref={mobileRef} className={fieldTone(mobileOk, phone.length > 0 && !mobileOk)} aria-label="Mobile" inputMode="tel" value={phone} onChange={(event) => setPhone(tidyMobileInput(event.target.value))} onPaste={(event) => { event.preventDefault(); setPhone(tidyMobileInput(event.clipboardData.getData("text"))); }} required /></label>
              <label className="field span-8"><span className="field-label req-label">Customer name <i className="req-star">*</i></span><input className={fieldTone(nameOk)} aria-label="Customer name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} required /></label>
              <label className="field span-4"><span className="field-label">Pincode</span><input aria-label="Pincode" className={pinError ? "pin-bad" : pinHint ? "req-ok" : ""} inputMode="numeric" maxLength={6} value={pincode} onChange={(event) => void applyPincode(event.target.value)} />{pinHint && <span className="pill good">{pinHint}</span>}{pinError && <span className="pill bad">{pinError}</span>}{pinNote && <span className="muted">{pinNote}</span>}</label>
              <label className="field span-4"><span className="field-label req-label">State <i className="req-star">*</i></span><select className={fieldTone(Boolean(stateId))} aria-label="State" value={stateId} onChange={(event) => void changeState(event.target.value)} required><option value="">State</option>{states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label req-label">District <i className="req-star">*</i></span><select className={fieldTone(Boolean(districtId))} aria-label="District" value={districtId} onChange={(event) => void changeDistrict(event.target.value)} required disabled={!stateId}><option value="">{stateId ? "District" : "Choose State first"}</option>{districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}</select></label>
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
          <section className={`book-card ${card2Left ? "card-pending" : "card-ready"}`}>
            <header className="book-card-head"><span>2</span><div><h2>Product &amp; Govt Portal</h2><p>Category, serial, warranty, and the portal ticket.</p></div><SectionStatus left={card2Left} /></header>
            <div className="book-grid">
              <label className="field span-4"><span className="field-label req-label">Product category <i className="req-star">*</i></span><select className={fieldTone(Boolean(categoryId))} aria-label="Product category" value={categoryId} onChange={(event) => chooseCategory(event.target.value)}><option value="">Category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{companyNote && <span className="muted">{companyNote}</span>}</label>
              <label className="field span-4"><span className="field-label req-label">Product / model <i className="req-star">*</i></span><select className={fieldTone(Boolean(productId))} aria-label="Product" value={productId} onChange={(event) => chooseProduct(event.target.value)}><option value="">Product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">Brand</span><select aria-label="Brand" value={brandId} onChange={(event) => setBrandId(event.target.value)}><option value="">Brand</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
              <label className="field span-4"><span className="field-label">HP / capacity</span><input aria-label="HP or capacity" value={hpLabel} onChange={(event) => setHpLabel(event.target.value)} /></label>
              <label className="field span-4"><span className="field-label">Head</span><input aria-label="Head" value={headLabel} onChange={(event) => setHeadLabel(event.target.value)} /></label>
              <label className="field span-4"><span className="field-label">Warranty</span><input aria-label="Warranty" value={warranty} onChange={(event) => setWarranty(event.target.value)} /></label>
              <label className="field span-6"><span className={`field-label ${serialNeeded ? "req-label" : ""}`}>Serial number{serialNeeded ? <> <i className="req-star">*</i></> : null}</span><input className={serialNeeded && !serialUnavailable ? fieldTone(Boolean(serial.trim()) && !serialProblem, Boolean(serialProblem)) : ""} aria-label="Serial number" value={serial} onChange={(event) => setSerial(event.target.value.toUpperCase())} onBlur={() => setSerial(serial.trim())} disabled={serialUnavailable} />{serialProblem && <span className="pill bad">{serialProblem}</span>}{serialProblem && <button type="button" className="btn line" onClick={() => { setSerialUnavailable(true); setSerial(""); }}>Mark serial not available</button>}</label>
              <label className="field span-6"><span className="field-label">Purchase date</span><input aria-label="Purchase date" type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></label>
              <label className="chip span-12"><input type="checkbox" checked={serialUnavailable} onChange={(event) => setSerialUnavailable(event.target.checked)} /> Serial not available</label>
              {serialUnavailable && <label className="field span-6"><span className="field-label req-label">Serial reason <i className="req-star">*</i></span><select className={fieldTone(Boolean(serialReason))} aria-label="Serial reason" value={serialReason} onChange={(event) => setSerialReason(event.target.value)}>{SERIAL_UNAVAILABLE_REASONS.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}</select></label>}
              <label className="field span-4"><span className="field-label">Portal</span><select aria-label="Portal" value={portal} onChange={(event) => setPortal(event.target.value)}><option value="">Direct</option>{PORTALS.filter((item) => item.id !== "NONE").map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <label className="field span-4"><span className={`field-label ${portalRequired ? "req-label" : ""}`}>Portal ticket no.{portalRequired ? <> <i className="req-star">*</i></> : null}</span><input className={portalRequired ? fieldTone(Boolean(portalNo.trim() || saralId.trim())) : ""} aria-label="Portal ticket no." value={portalNo} onChange={(event) => setPortalNo(event.target.value.toUpperCase())} onBlur={() => setPortalNo(tidyCode(portalNo))} /></label>
              <label className="field span-4"><span className={`field-label ${portalRequired ? "req-label" : ""}`}>Saral ID{portalRequired ? <> <i className="req-star">*</i></> : null}</span><input className={portalRequired ? fieldTone(Boolean(portalNo.trim() || saralId.trim())) : ""} aria-label="Saral ID" value={saralId} onChange={(event) => setSaralId(event.target.value.toUpperCase())} onBlur={() => setSaralId(tidyCode(saralId))} /></label>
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
          <section className={`book-card ${card3Left ? "card-pending" : "card-ready"}`}>
            <header className="book-card-head"><span>3</span><div><h2>Issue &amp; Remarks</h2><p>Type, fault, then remarks.</p></div><SectionStatus left={card3Left} /></header>
            <div className="book-stack">
              <div>
                <span className="field-label req-label">Complaint type <i className="req-star">*</i></span>
                <div className={`seg-bar ${fieldTone(Boolean(callType))}`} role="radiogroup" aria-label="Complaint type">
                  {BOOK_CALL_TYPES.map((item) => <button type="button" key={item.id} className={callType === item.id ? "on" : ""} onClick={() => changeCallType(item.id)}>{item.label}</button>)}
                </div>
              </div>
              <label className="field"><span className="field-label">Search faults</span><input aria-label="Search faults" value={faultQuery} onChange={(event) => setFaultQuery(event.target.value)} placeholder="Search a fault, including older combined names" /></label>
              <label className="field"><span className="field-label req-label">Related issue / fault <i className="req-star">*</i></span>
                <select className={fieldTone(Boolean(natureId))} aria-label="Issue or fault" value={natureId} onChange={(event) => setNatureId(event.target.value)} required>
                  <option value="">Choose issue</option>
                  {issues.map((issue) => <option key={issue.id} value={issue.id}>{issue.name}</option>)}
                </select>
              </label>
              <div className="fault-chips">{issues.slice(0, 6).map((issue) => <button type="button" key={issue.id} className={`chip ${natureId === issue.id ? "on" : ""}`} onClick={() => setNatureId(issue.id)}>{issue.name}</button>)}</div>
              <label className="field"><span className={`field-label ${remarksNeeded ? "req-label" : ""}`}>Remarks{remarksNeeded ? <> <i className="req-star">*</i></> : null}</span><textarea className={remarksNeeded ? fieldTone(Boolean(remarks.trim())) : ""} aria-label="Remarks" rows={4} value={remarks} onChange={(event) => setRemarks(event.target.value)} required={remarksNeeded} /></label>
            </div>
          </section>
        </div>
        <aside className="book-side">
          <section className="book-card live-summary">
            <header className="live-summary-head">
              <div>
                <h2>Live Ticket Summary</h2>
                <p className="mono muted">{ticketPreview}</p>
              </div>
              <span className={`pill ${readyToBook ? "good" : "warn"}`}>{readyToBook ? "✓ Ready" : "Pending"} · {filled}/{checks.total}</span>
            </header>
            <div className="progress-track" aria-hidden><span style={{ width: `${(filled / checks.total) * 100}%` }} /></div>
            <section className={`live-mini ${card1Left ? "pending" : "ready"}`}>
              <h3>Customer &amp; Location <span className={`pill ${card1Left ? "warn" : "good"}`}>{card1Left ? "Pending" : "✓ Ready"}</span></h3>
              <dl className="info-rows">
                <div><dt>Name</dt><dd>{customerName.trim() || <span className="pill warn">Pending</span>}</dd></div>
                <div><dt>Mobile</dt><dd>{phone || <span className="pill warn">Pending</span>}</dd></div>
                <div><dt>Place</dt><dd>{[village, districtName, stateName].filter(Boolean).join(" · ") || <span className="pill warn">Pending</span>}</dd></div>
                <div><dt>Pincode</dt><dd>{pinHint ? <span className="pill good">Verified</span> : pinError ? <span className="pill bad">Not found</span> : <span className="muted">Optional</span>}</dd></div>
              </dl>
            </section>
            <section className={`live-mini ${card2Left ? "pending" : "ready"}`}>
              <h3>Product &amp; Portal <span className={`pill ${card2Left ? "warn" : "good"}`}>{card2Left ? "Pending" : "✓ Ready"}</span></h3>
              <dl className="info-rows">
                <div><dt>Brand</dt><dd>{brandName}</dd></div>
                {(categoryName || selectedProduct?.name) ? <div><dt>Category &amp; Model</dt><dd>{[categoryName, selectedProduct?.name].filter(Boolean).join(" · ")}</dd></div> : <div><dt>Category &amp; Model</dt><dd><span className="pill warn">Pending</span></dd></div>}
                {(hpLabel || headLabel) && <div><dt>HP / Head</dt><dd>{[hpLabel, headLabel].filter(Boolean).join(" · ")}</dd></div>}
                {(serial || serialUnavailable || warranty) && <div><dt>Serial / Warranty</dt><dd>{serialUnavailable ? "Serial not available" : serial || "—"} {warranty && <span className="pill info">{warranty}</span>}</dd></div>}
                {serialNeeded && !serial && !serialUnavailable && <div><dt>Serial</dt><dd><span className="pill warn">Pending</span></dd></div>}
                {(portal || portalNo || saralId) && <div><dt>Portal</dt><dd>{[portal || "Direct", portalNo, saralId].filter(Boolean).join(" · ")}</dd></div>}
              </dl>
            </section>
            <section className={`live-mini ${card3Left ? "pending" : "ready"}`}>
              <h3>Issue &amp; Auto-SLA <span className={`pill ${card3Left ? "warn" : "good"}`}>{card3Left ? "Pending" : "✓ Ready"}</span></h3>
              <dl className="info-rows">
                <div><dt>Complaint Type</dt><dd>{callTypeLabel}</dd></div>
                <div><dt>Fault</dt><dd>{selectedIssue?.name || <span className="pill warn">Pending</span>}</dd></div>
                <div><dt>Govt Portal SLA</dt><dd>{sla && slaDate ? <span className="pill penalty">{portal} · {sla.slaDays * 24}-hr SLA · ₹{sla.penaltyPerDay}/day after {formatDay(slaDate)}</span> : <span className="muted">Direct call · no portal penalty</span>}</dd></div>
              </dl>
            </section>
            <div className="live-summary-foot">
              <span className={`pill ${gate.pillTone}`}>{gate.pill}</span>
              {recentCount >= 2 && <span className="pill warn">{recentCount} complaints in 90 days</span>}
              {(history?.complaints.length ?? 0) > 0 && <button type="button" className="btn line" onClick={() => setHistoryOpen(true)}>Past Complaints · Customer 360°</button>}
              <span className={`pill ${readyToBook ? "good" : "warn"}`}>{readyToBook ? "Ready to Book" : "Not ready yet"}</span>
            </div>
            {(gate.blocked || serialBlock) && <p className="booking-blocked" role="alert">{serialBlock || BOOKING_BLOCKED_MESSAGE}</p>}
            {liveOpen.length > 0 && (
              <div className="open-complaint-side">
                {liveOpen.map((row) => (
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
            )}
            {gate.showOverride && <label><input type="checkbox" checked={ack} onChange={(event) => setAck(event.target.checked)} /> Override</label>}
            {gate.showOverride && <input value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} placeholder="Reason" aria-label="Duplicate override reason" />}
          </section>
        </aside>
        {error && <div className="banner bad">{error}</div>}
        <div className="book-sticky">
          {serialBlock || gate.blocked ? <p className="booking-blocked" role="alert">{serialBlock || BOOKING_BLOCKED_MESSAGE}</p> : <span className="muted">Ctrl+Enter logs the complaint</span>}
          <button type="button" className="btn line" onClick={() => window.location.reload()}>Cancel</button>
          <button className="btn log-complaint" disabled={pending || gate.blocked}>{pending ? <><span className="btn-spinner" aria-hidden /> Logging…</> : "Log Complaint"}</button>
        </div>
      </form>
      {confirmOpen && booked && (
        <div className="parser-modal booked-modal" role="dialog" aria-label="Complaint booked confirmation">
          <section className="book-card booked-card">
            <div className="booked-check" aria-hidden>✓</div>
            <h2>Complaint Booked</h2>
            <p className="booked-ticket mono">{booked.ticketNo}</p>
            <button type="button" className="btn line" onClick={async () => {
              await navigator.clipboard.writeText(booked.ticketNo);
              setCopied(true);
            }}>{copied ? "Copied" : "Copy Ticket ID"}</button>
            <p className="muted">Read this Ticket ID to the customer on the call</p>
            <div className="booked-summary">
              <span><b>Customer</b> {booked.customerName}</span>
              <span><b>Mobile</b> {booked.phone}</span>
              <span><b>District / State</b> {booked.place}</span>
              <span><b>Portal &amp; SLA</b> {booked.slaLine}</span>
            </div>
            <div className="book-actions">
              <button type="button" className="btn" onClick={bookAnother}>Book Next Complaint</button>
              <a className="btn line" href={`/complaints/${booked.ticketNo}`}>Open Complaint Detail</a>
              {whatsappOk && <a className="btn line" href={`https://wa.me/91${booked.phone}?text=${encodeURIComponent(`Oswal: complaint ${booked.ticketNo} is registered.`)}`}>Send WhatsApp Update</a>}
            </div>
          </section>
        </div>
      )}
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
    </div>
  );
}

function mergeOpenComplaints(primary: OpenComplaint[], historyRows: HistoryComplaint[]) {
  const extra: OpenComplaint[] = historyRows
    .filter((row) => !complaintIsClosed(row.status))
    .map((row) => ({
      ticketNo: row.ticketNo,
      status: row.status,
      bookDate: row.bookDate,
      technician: row.technician,
      problem: row.problem ?? null,
      natureText: row.problem ?? null,
    }));
  const seen = new Set<string>();
  const merged: OpenComplaint[] = [];
  for (const row of [...primary, ...extra]) {
    if (complaintIsClosed(row.status) || seen.has(row.ticketNo)) continue;
    seen.add(row.ticketNo);
    merged.push(row);
  }
  return merged;
}

function SectionStatus({ left }: { left: number }) {
  return left === 0
    ? <em className="section-status pill good">✓ Ready</em>
    : <em className="section-status pill warn">{left} required left</em>;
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
