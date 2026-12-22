"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { showToast } from "@/components/toast";
import { compressImage } from "@/lib/compress-image";
import { PORTALS } from "@/lib/portal";
import { TechnicianPicker } from "@/components/technician-picker";
import type { TechnicianOption } from "@/lib/technician-picker";

export function DetailActions({ complaint, engineers, place, problems, solutions, checks, can, canApprove, portalTicket, hideAttach = false }: {
  complaint: { id: string; status: string; portal: string | null; portalNo: string | null; portalStatus: string | null };
  engineers: TechnicianOption[];
  place?: { stateId?: string | null; districtId?: string | null; districtName?: string | null; stateName?: string | null };
  problems: { id: string; name: string }[];
  solutions: { id: string; name: string }[];
  checks: { id: string; name: string }[];
  can: { assign: boolean; hold: boolean; close: boolean; happy: boolean; cancel: boolean; note: boolean; reopen: boolean };
  canApprove?: boolean;
  portalTicket?: boolean;
  hideAttach?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [panel, setPanel] = useState<string>("");

  async function send(body: object) {
    const response = await fetch(`/api/desk/complaints/${complaint.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json();
    if (!response.ok) {
      const message = payload.error ?? "Could not update";
      setError(message);
    }
    else {
      setError("");
      setSuccess(body && typeof body === "object" && "action" in body && (body.action === "assign" || body.action === "unassign") ? (body.action === "unassign" ? "Ticket returned to Unassigned." : "Technician assigned.") : "");
      setPanel("");
      router.refresh();
    }
  }

  return (
    <div className="stack detail-actions">
      <div className="action-bar">
        {can.assign && <button type="button" className="btn line" onClick={() => setPanel("assign")}>{complaint.status === "OPEN" ? "Assign" : "Assign / Reassign"}</button>}
        {can.assign && complaint.status !== "OPEN" && <button type="button" className="btn line" onClick={() => { if (window.confirm("Return this ticket to Unassigned?")) void send({ action: "unassign" }); }}>Unassign</button>}
        <details className="update-status">
          <summary className="btn line">Update Status</summary>
          <div className="row-more-menu">
            {can.hold && <button type="button" onClick={() => setPanel("hold")}>Hold</button>}
            {can.close && <button type="button" onClick={() => setPanel("close")}>Close</button>}
            {can.happy && <button type="button" onClick={() => setPanel("happy")}>Happy calling</button>}
            {can.cancel && <button type="button" onClick={() => setPanel("cancel")}>Cancel</button>}
            {can.reopen && <button type="button" onClick={() => send({ action: "reopen" })}>Reopen</button>}
            <button type="button" onClick={() => setPanel("portal")}>Portal</button>
            {canApprove && complaint.status === "PENDING_CLOSURE" && <button type="button" onClick={() => setPanel("approve")}>Approve closure</button>}
            {canApprove && complaint.status === "PENDING_CLOSURE" && <button type="button" onClick={() => setPanel("reject")}>Reject closure</button>}
          </div>
        </details>
      </div>
      {portalTicket && !hideAttach && <p className="muted">This is a portal ticket. Closing from the desk sends it for manager approval. The technician must close it with a photo, GPS within 100 m, and the farmer OTP.</p>}
      {error && <div className="banner bad">{error}</div>}
      {success && <div className="banner">{success}</div>}
      {panel === "assign" && (
        <form className="filters" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const engineerId = String(data.get("engineerId") ?? ""); if (!engineerId) { setError("Choose a technician"); return; } send({ action: "assign", engineerId }); }}>
          <TechnicianPicker engineers={engineers} complaint={place ?? {}} />
          <button className="btn">Assign</button>
        </form>
      )}
      {panel === "portal" && (
        <form className="filters" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); send({ action: "portal", portal: data.get("portal"), portalNo: data.get("portalNo"), portalStatus: data.get("portalStatus") }); }}>
          <label className="stack">Portal<select name="portal" defaultValue={complaint.portal ?? ""} aria-label="Portal"><option value="">Not set</option>{PORTALS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="stack">Portal complaint no<input name="portalNo" aria-label="Portal complaint number" defaultValue={complaint.portalNo ?? ""} /></label>
          <label className="stack">Portal status<input name="portalStatus" aria-label="Portal status" defaultValue={complaint.portalStatus ?? ""} /></label>
          <button className="btn">Save portal</button>
        </form>
      )}
      {panel === "approve" && (
        <form className="filters" onSubmit={(event) => { event.preventDefault(); send({ action: "approveClosure", remarks: new FormData(event.currentTarget).get("reason") }); }}>
          <label className="stack">Approval reason<input name="reason" aria-label="Approval reason" required /></label>
          <button className="btn">Approve closure</button>
        </form>
      )}
      {panel === "reject" && (
        <form className="filters" onSubmit={(event) => { event.preventDefault(); send({ action: "rejectClosure", remarks: new FormData(event.currentTarget).get("reason") }); }}>
          <label className="stack">Rejection reason<input name="reason" aria-label="Rejection reason" required /></label>
          <button className="btn">Reject closure</button>
        </form>
      )}
      {panel === "hold" && (
        <form className="filters" onSubmit={(event) => { event.preventDefault(); send({ action: "hold", holdReason: new FormData(event.currentTarget).get("reason") }); }}>
          <label className="stack">Hold reason<input name="reason" aria-label="Hold reason" required /></label>
          <button className="btn">Hold</button>
        </form>
      )}
      {panel === "close" && (
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const checklist = checks.filter((item) => data.get(`check-${item.id}`) === "on").map((item) => ({ itemId: item.id, checked: true }));
          send({ action: "close", problemId: data.get("problemId"), solutionId: data.get("solutionId"), problemText: data.get("problemText"), solutionText: data.get("solutionText"), checklist, serialNo: data.get("serialNo"), missingSerialReason: data.get("missingSerialReason"), nameplateCaptured: data.get("nameplate") === "on" });
        }}>
          <select name="problemId"><option value="">Actual problem</option>{problems.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
          <label className="stack">Problem<input name="problemText" aria-label="Problem" /></label>
          <select name="solutionId"><option value="">Actual solution</option>{solutions.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
          <label className="stack">Solution<input name="solutionText" aria-label="Solution" /></label>
          <label className="stack">Serial number<input name="serialNo" aria-label="Serial number" /></label>
          <label className="chip"><input type="checkbox" name="nameplate" /> Nameplate photo taken</label>
          <label className="stack">Missing serial reason<input name="missingSerialReason" aria-label="Missing serial reason" /></label>
          <div className="chips">{checks.map((item) => <label key={item.id} className="chip"><input type="checkbox" name={`check-${item.id}`} /> {item.name}</label>)}</div>
          <button className="btn">Close complaint</button>
        </form>
      )}
      {panel === "happy" && (
        <form className="filters" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); send({ action: "happy", rating: Number(data.get("rating")), remarks: data.get("remarks") }); }}>
          <select name="rating" defaultValue="5">{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select>
          <label className="stack">Remarks<input name="remarks" aria-label="Remarks" /></label>
          <button className="btn">Save feedback</button>
        </form>
      )}
      {panel === "cancel" && (
        <form className="filters" onSubmit={(event) => { event.preventDefault(); send({ action: "cancel", cancelReason: new FormData(event.currentTarget).get("reason") }); }}>
          <label className="stack">Cancel reason<input name="reason" aria-label="Cancel reason" required /></label>
          <button className="btn">Cancel complaint</button>
        </form>
      )}
      {panel === "note" && (
        <form className="stack" onSubmit={(event) => { event.preventDefault(); send({ action: "note", note: new FormData(event.currentTarget).get("note") }); }}>
          <label className="stack">Note<textarea name="note" aria-label="Note" required /></label>
          <button className="btn">Add note</button>
        </form>
      )}
      {!hideAttach && <form className="filters" onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const file = data.get("file");
        if (file instanceof File) data.set("file", await compressImage(file));
        data.set("complaintId", complaint.id);
        const response = await fetch("/api/desk/attachments", { method: "POST", body: data });
        if (!response.ok) showToast("Could not attach the photo");
        router.refresh();
      }}>
        <input type="file" name="file" required />
        <button className="btn line">Attach</button>
      </form>}
    </div>
  );
}
