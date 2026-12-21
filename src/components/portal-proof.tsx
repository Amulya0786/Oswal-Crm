"use client";

import { SiteCapture } from "@/components/site-capture";

export function PortalProof({ complaintId, missing, canUpload, ticketNo, place }: { complaintId: string; missing: string[]; canUpload: boolean; ticketNo?: string; place?: string }) {
  return (
    <section className="panel" style={{ marginTop: 12 }}>
      <h2>Portal proof</h2>
      {missing.length ? <p className="banner">Still missing before portal closure: {missing.join(", ")}.</p> : <p>Site video and signed JCR are on file.</p>}
      {canUpload && ticketNo && <SiteCapture complaintId={complaintId} ticketNo={ticketNo} place={place ?? ""} />}
      {canUpload && (
        <div className="filters">
          <ProofUpload complaintId={complaintId} slot="SITE_VIDEO" label="Site video" accept="video/*" />
          <ProofUpload complaintId={complaintId} slot="JCR" label="Signed JCR" accept="image/*,application/pdf" />
        </div>
      )}
    </section>
  );
}

function ProofUpload({ complaintId, slot, label, accept }: { complaintId: string; slot: string; label: string; accept: string }) {
  return (
    <label className="stack">{label}
      <input type="file" accept={accept} onChange={async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const body = new FormData();
        body.set("file", file);
        body.set("slot", slot);
        body.set("complaintId", complaintId);
        const response = await fetch("/api/desk/media", { method: "POST", body });
        if (response.ok) window.location.reload();
        else window.alert((await response.json()).error ?? "Upload failed");
      }} />
    </label>
  );
}
