import Link from "next/link";
import { notFound } from "next/navigation";
import { getScope } from "@/server/auth";
import { getComplaint } from "@/server/complaints";
import { prisma } from "@/server/db";
import { DetailActions } from "@/components/detail-actions";
import { labelOf, CALL_TYPES, STATUSES, PRIORITIES, statusClass } from "@/lib/labels";
import { isPortalTicket, portalLabel } from "@/lib/portal";
import { assessPortalPenalty } from "@/lib/portal-penalty";
import { missingPortalProof, portalMismatch } from "@/lib/portal-reconcile";
import { loadPortalRules } from "@/server/portal-monitor";
import { PortalProof } from "@/components/portal-proof";
import { placeImageSlots } from "@/lib/image-slots";
import { ImageGrid } from "@/components/image-grid";
import { ageDays, formatDay, formatWhen } from "@/lib/time";
import { coverStatus } from "@/lib/history";
import { VoiceBox } from "@/components/voice-box";
import { NameReviewChip } from "@/components/name-review";
import { ClickToCall } from "@/components/click-to-call";
import { fraudReasons } from "@/lib/fraud-guard";

export const metadata = { title: "Complaint" };

export default async function ComplaintDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { user, scope } = await getScope();
  if (!user) return null;
  const { id } = await params;
  const sp = await searchParams;
  const complaint = await getComplaint(user, scope, id);
  if (!complaint) notFound();
  const [engineers, problems, solutions, checks] = await Promise.all([
    prisma.engineer.findMany({ where: { companyId: complaint.companyId, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.actualProblem.findMany({ orderBy: { name: "asc" } }),
    prisma.actualSolution.findMany({ orderBy: { name: "asc" } }),
    prisma.checkItem.findMany({ orderBy: { sort: "asc" } }),
  ]);
  const age = ageDays(complaint.bookDate, complaint.closedAt ?? new Date());
  const rules = await loadPortalRules();
  const penalty = assessPortalPenalty({ portal: complaint.portal, stateName: complaint.stateName, status: complaint.status, bookDate: complaint.bookDate, rules });
  const mismatch = portalMismatch(complaint);
  const missingProof = isPortalTicket(complaint.portal) ? missingPortalProof(complaint.media.map((file) => file.kind)) : [];
  const arrived = await prisma.visitCheck.findFirst({ where: { complaintId: complaint.id, kind: "ARRIVE" }, select: { id: true } });
  const serialCount = complaint.serialNorm ? await prisma.complaint.count({ where: { serialNorm: complaint.serialNorm } }) : 0;
  const audit = fraudReasons({ assignedAt: complaint.assignedAt, closedAt: complaint.closedAt, arrived: Boolean(arrived), gpsFar: complaint.gpsFar, closeDistanceKm: complaint.closeDistanceKm, serialCount });
  if (complaint.msedclVideoUrl) {
    const videoAt = missingProof.indexOf("site video");
    if (videoAt >= 0) missingProof.splice(videoAt, 1);
  }
  return (
    <div>
      {sp.new && <div className="banner">Booked. Comp. No is {complaint.ticketNo}.</div>}
      <div className="page-head">
        <div>
          <p className="kicker">{complaint.company.legalName}</p>
          <h1 className="mono">{complaint.ticketNo}</h1>
          <p>
            <span className={statusClass(complaint.status)}>{labelOf(STATUSES, complaint.status)}</span>
            {audit.length > 0 && <span className="pill bad">Risk / Audit</span>}
            {" "}<span className="pill info">{portalLabel(complaint.portal)}</span>
            {" "}{labelOf(CALL_TYPES, complaint.callType)} · {labelOf(PRIORITIES, complaint.priority)} · {age} days
            {complaint.slaBreached && " · SLA breached"}
            {complaint.slaRisk && ` · At risk: ${complaint.slaRiskReason ?? ""}`}
            {complaint.repeatOfTicket && ` · repeat of ${complaint.repeatOfTicket}`}
            {complaint.repeatWindow ? ` · repeat failure within ${complaint.repeatWindow} days` : ""}
          </p>
        </div>
        <div className="detail-actions-row">
          <a className="btn line" href="#portal-proof">Upload Site Video</a>
          <Link className="btn line" href={`/complaints/${complaint.ticketNo}/card`}>Generate JCR</Link>
          <a className="btn" href="#closure">Mark Closed</a>
          <Link className="btn line" href="/complaints">Back to list</Link>
        </div>
      </div>
      <div className="detail-split">
        <div>
          <section className="panel detail-card">
            <h2>Customer &amp; Site</h2>
            <p><b>{complaint.customerId ? <Link href={`/customers/${complaint.customerId}`}>{complaint.customerName}</Link> : complaint.customerName}</b> <NameReviewChip name={complaint.customerName} /><br />{complaint.phone}<br />{complaint.address}</p>
            <ClickToCall phone={complaint.phone} complaintId={complaint.id} />
            <p>{complaint.areaName} · {complaint.districtName} · {complaint.stateName} · {complaint.pincode}</p>
          </section>
          <section className="panel detail-card" style={{ marginTop: 12 }}>
            <h2>Product &amp; Warranty</h2>
            <p>{complaint.natureText}<br />{complaint.assetId ? <Link href={`/assets/${complaint.assetId}`}>{complaint.productDetails}</Link> : complaint.productDetails}<br />Serial {complaint.serialNo ?? (complaint.serialPending ? `Pending (${complaint.missingSerialReason ?? complaint.serialUnavailableReason ?? "not captured"})` : "—")} · Brand {complaint.brandName ?? "—"}</p>
            {complaint.asset && <p className="muted">{coverStatus(complaint.asset).warranty} · {coverStatus(complaint.asset).amc}</p>}
            {complaint.problemNote && <p>{complaint.problemNote}</p>}
            {complaint.missingSerialReason && <p>Closed without a serial: {complaint.missingSerialReason}</p>}
            <p>Booked {formatWhen(complaint.bookDate)} by {complaint.callBy}. Schedule {formatWhen(complaint.scheduleDate)}.</p>
            <p>Source {complaint.source}. Final status {complaint.finalStatus ?? "—"}.</p>
          </section>
          <section className="panel detail-card" style={{ marginTop: 12 }}>
            <h2>Govt Portal SLA Guard</h2>
            <p>Portal {portalLabel(complaint.portal)} · Portal no {complaint.portalNo || complaint.msedclRequestNo || complaint.saralId || "—"} · Portal status {complaint.portalStatus || complaint.msedclStatus || "—"} · Internal status {labelOf(STATUSES, complaint.status)}</p>
            <p>{age} days elapsed{penalty ? ` · ₹${penalty.penaltyRupees} penalty accrued · SLA ${penalty.remainingDays} days left` : ""}</p>
            {penalty?.badges.length ? <p>{penalty.badges.map((badge) => <span className="pill penalty" key={badge}>{badge}</span>)}</p> : <p><span className="pill good">On track</span></p>}
            {mismatch && <p className="banner">Portal Closure Pending / Mismatch. The desk has closed this ticket and the portal has not.</p>}
            <p>Video {missingProof.includes("site video") ? "pending" : "on file"} · JCR {missingProof.includes("signed JCR") ? "pending" : "on file"}</p>
            <p>Saral {complaint.saralId ?? "—"} · Scheme {complaint.schemeName ?? "—"} · Consumer {complaint.msedclConsumerNo ?? "—"}</p>
            {complaint.status === "PENDING_CLOSURE" && <p>Waiting for closure approval. {complaint.holdReason}</p>}
            {complaint.gpsSiteUnknown && <p>GPS was recorded. The site has no saved coordinates.</p>}
          </section>
          <section className="panel stack detail-card" id="closure" style={{ marginTop: 12 }}>
            <h2>Assignment and closure</h2>
            {audit.length > 0 && <div className="banner bad">{audit.join(" · ")}</div>}
            <p>{complaint.assignedName ?? "Unassigned"}</p>
            {complaint.assignReason && <p className="muted">{complaint.assignReason}</p>}
            {complaint.escalatedTo && <p>Escalated to {complaint.escalatedTo.name} ({complaint.escalatedTo.role})</p>}
            {complaint.actualProblem && <p>Problem: {complaint.actualProblem}<br />Solution: {complaint.actualSolution}</p>}
            {complaint.happyRating && <p>Happy calling {complaint.happyRating}/5. {complaint.happyRemarks}</p>}
            <DetailActions complaint={{ id: complaint.id, status: complaint.status, portal: complaint.portal, portalNo: complaint.portalNo, portalStatus: complaint.portalStatus }} engineers={engineers} problems={problems} solutions={solutions} checks={checks} can={user.caps} canApprove={["ADMIN", "STATE_HEAD", "AREA_MANAGER"].includes(user.role)} portalTicket={isPortalTicket(complaint.portal)} />
          </section>
        </div>
        <div>
          <section className="panel">
            <h2>Activity timeline</h2>
            <p className="muted">Calls, recordings, and WhatsApp messages appear here with the other ticket events.</p>
            <ul className="timeline">
              {complaint.timeline.map((item, index) => (
                <li key={`${item.at}-${index}`}><b>{item.type}</b> · {formatWhen(item.at)}<div>{item.message}</div>{item.actorName && <div className="muted">{item.actorName}</div>}</li>
              ))}
            </ul>
          </section>
          <div id="portal-proof">
            <PortalProof complaintId={complaint.id} missing={missingProof} canUpload={user.caps.note || user.caps.close || user.caps.book} ticketNo={complaint.ticketNo} place={[complaint.areaName, complaint.districtName].filter(Boolean).join(", ")} />
          </div>
          <section className="panel" style={{ marginTop: 12 }}>
            <h2>Photo, JCR, and video proof</h2>
            <ImageGrid
              complaintId={complaint.id}
              canUpload={user.caps.note || user.caps.close || user.caps.book}
              files={placeImageSlots([
                ...complaint.media.map((file) => ({ id: file.id, kind: file.kind, name: file.note || file.kind, source: "media" as const })),
                ...complaint.attachments.map((file) => ({ id: file.id, kind: "FILE", name: file.fileName, source: "attachment" as const })),
              ])}
            />
          </section>
          <VoiceBox complaintId={complaint.id} />
        </div>
      </div>
      <section className="panel" style={{ marginTop: 12 }}>
        <div className="section-head">
          <h2>Customer and asset history</h2>
          <span className="row-actions">
            {complaint.customerId && <Link className="btn line" href={`/customers/${complaint.customerId}`}>Customer 360</Link>}
            {complaint.assetId && <Link className="btn line" href={`/assets/${complaint.assetId}`}>Asset history</Link>}
          </span>
        </div>
        <ul className="timeline">
          {complaint.relatedTickets.map((item) => (
            <li key={item.id}>
              <b><Link className="mono" href={`/complaints/${item.ticketNo}`}>{item.ticketNo}</Link></b>
              {" "}· {formatDay(item.bookDate)} · <span className={statusClass(item.status)}>{labelOf(STATUSES, item.status)}</span>
              {item.sameAsset ? " · this product" : " · other product"}
              <div>{item.assignedName ?? "Unassigned"} · {item.actualProblem || item.natureText || "Problem not recorded"}</div>
              {item.actualSolution && <div className="muted">Resolution: {item.actualSolution}</div>}
              {!!item.spares.length && <div className="muted">Spares: {item.spares.join(", ")}</div>}
              {item.events.slice(-3).map((event) => <div key={event.at + event.type} className="muted">{formatWhen(event.at)} · {event.message}</div>)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
