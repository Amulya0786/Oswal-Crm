import Link from "next/link";
import { notFound } from "next/navigation";
import { getScope } from "@/server/auth";
import { getComplaint } from "@/server/complaints";
import { prisma } from "@/server/db";
import { DetailActions } from "@/components/detail-actions";
import { labelOf, CALL_TYPES, STATUSES, statusClass } from "@/lib/labels";
import { isPortalTicket, portalLabel } from "@/lib/portal";
import { assessPortalPenalty } from "@/lib/portal-penalty";
import { missingPortalProof, portalMismatch } from "@/lib/portal-reconcile";
import { loadPortalRules } from "@/server/portal-monitor";
import { PortalProof } from "@/components/portal-proof";
import { placeImageSlots } from "@/lib/image-slots";
import { ImageGrid } from "@/components/image-grid";
import { ageDays, formatWhen } from "@/lib/time";
import { coverStatus } from "@/lib/history";
import { VoiceBox } from "@/components/voice-box";
import { NameReviewChip } from "@/components/name-review";
import { ClickToCall } from "@/components/click-to-call";
import { fraudReasons } from "@/lib/fraud-guard";
import { FollowUpNote } from "@/components/follow-up-note";
import { HappyVerifyCard } from "@/components/happy-verify-card";
import { Customer360Modal } from "@/components/customer-360-modal";
import { BlockerEditor } from "@/components/blocker-editor";
import { canonicalDistrictName } from "@/lib/india-post-places";
import { listAssignableEngineers } from "@/server/assignment";

export const metadata = { title: "Complaint" };

function timelineKind(type: string) {
  const key = type.toUpperCase();
  if (key.includes("CREATE") || key === "BOOKED") return { icon: "●", label: "Booked" };
  if (key.includes("ASSIGN")) return { icon: "➜", label: "Assigned" };
  if (key === "NOTE") return { icon: "✎", label: "Follow-up Note" };
  if (key.includes("VISIT") || key === "ARRIVE") return { icon: "⌖", label: "Site Visit" };
  if (key.includes("MEDIA") || key.includes("PHOTO") || key.includes("VIDEO")) return { icon: "▣", label: "Media Uploaded" };
  if (key.includes("HAPPY")) return { icon: "☎", label: "Happy Calling" };
  return { icon: "◆", label: "Status Changed" };
}

export default async function ComplaintDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { user, scope } = await getScope();
  if (!user) return null;
  const { id } = await params;
  const sp = await searchParams;
  const complaint = await getComplaint(user, scope, id);
  if (!complaint) notFound();
  const [engineers, problems, solutions, checks] = await Promise.all([
    listAssignableEngineers(user, complaint.stateId ? [complaint.stateId] : []),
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
  const slaPill = penalty?.penaltyRupees
    ? `₹${penalty.penaltyRupees} penalty`
    : penalty?.overdue
      ? "SLA overdue"
      : penalty
        ? `${penalty.remainingDays}d SLA left`
        : complaint.slaBreached
          ? "SLA breached"
          : "Within SLA";
  return (
    <div className="ticket-workspace">
      {sp.new && <div className="banner">Booked. Comp. No is {complaint.ticketNo}.</div>}
      <header className="ticket-sticky">
        <div className="ticket-sticky-id">
          <Link href="/complaints">← Complaints</Link>
          <h1 className="mono">{complaint.ticketNo}</h1>
          <span className={statusClass(complaint.status)}>{labelOf(STATUSES, complaint.status)}</span>
          <span className="pill info">{portalLabel(complaint.portal)}</span>
          <span className={`pill ${penalty?.penaltyRupees || complaint.slaBreached ? "penalty" : "good"}`}>{slaPill}</span>
        </div>
        <div className="ticket-sticky-actions">
          <DetailActions hideAttach complaint={{ id: complaint.id, status: complaint.status, portal: complaint.portal, portalNo: complaint.portalNo, portalStatus: complaint.portalStatus }} place={{ stateId: complaint.stateId, districtId: complaint.districtId, districtName: complaint.districtName, stateName: complaint.stateName }} engineers={engineers} problems={problems} solutions={solutions} checks={checks} can={user.caps} canApprove={["ADMIN", "STATE_HEAD", "AREA_MANAGER"].includes(user.role)} portalTicket={isPortalTicket(complaint.portal)} />
          <ClickToCall phone={complaint.phone} complaintId={complaint.id} />
          <Link className="btn line" href={`/complaints/${complaint.ticketNo}/card`}>Print / JCR</Link>
        </div>
      </header>
      {isPortalTicket(complaint.portal) && <p className="muted ticket-portal-note">This is a portal ticket. Closing from the desk sends it for manager approval. The technician must close it with a photo, GPS within 100 m, and the farmer OTP.</p>}
      <div className="ticket-split">
        <div className="ticket-main">
          {(audit.length > 0 || mismatch) && (
            <div className="banner bad">
              {audit.length > 0 && <div>Fraud / Quality Audit · {audit.join(" · ")}</div>}
              {mismatch && <div>Portal Sync Warning · The desk has closed this ticket and the portal has not.</div>}
            </div>
          )}
          <FollowUpNote complaintId={complaint.id} canNote={user.caps.note} />
          <section className="panel detail-card">
            <h2>Activity Timeline</h2>
            <ol className="activity-timeline">
              {complaint.timeline.map((item, index) => {
                const kind = timelineKind(item.type);
                return (
                  <li key={`${item.at}-${index}`}>
                    <span className="timeline-icon" aria-hidden>{kind.icon}</span>
                    <div>
                      <b>{kind.label}</b> · {formatWhen(item.at)} IST
                      <div>{item.message}</div>
                      {item.actorName && <div className="muted">{item.actorName}</div>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
          <section className="panel detail-card" id="portal-proof">
            <h2>Site Proof &amp; Media Gallery</h2>
            {!complaint.media.length && !complaint.attachments.length && !complaint.msedclVideoUrl && <p className="muted">No geo-stamped photos, running-pump video, signature, or Digital JCR uploaded yet.</p>}
            {complaint.msedclVideoUrl && <p><a href={complaint.msedclVideoUrl}>Running-pump video</a></p>}
            {isPortalTicket(complaint.portal)
              ? <p>Digital JCR · Video {missingProof.includes("site video") ? "pending" : "on file"} · JCR {missingProof.includes("signed JCR") ? "pending" : "on file"}</p>
              : !complaint.media.length && !complaint.attachments.length && !complaint.msedclVideoUrl
                ? <p>No site proof uploaded yet</p>
                : <p>Site proof is on file.</p>}
            {isPortalTicket(complaint.portal) && <PortalProof complaintId={complaint.id} missing={missingProof} canUpload={user.caps.note || user.caps.close || user.caps.book} ticketNo={complaint.ticketNo} place={[complaint.areaName, complaint.districtName].filter(Boolean).join(", ")} />}
            <ImageGrid
              complaintId={complaint.id}
              canUpload={user.caps.note || user.caps.close || user.caps.book}
              files={placeImageSlots([
                ...complaint.media.map((file) => ({ id: file.id, kind: file.kind, name: file.note || file.kind, source: "media" as const })),
                ...complaint.attachments.map((file) => ({ id: file.id, kind: "FILE", name: file.fileName, source: "attachment" as const })),
              ])}
            />
            <VoiceBox complaintId={complaint.id} />
          </section>
          <HappyVerifyCard
            complaintId={complaint.id}
            status={complaint.status}
            happyStatus={complaint.happyStatus}
            happyAttempts={complaint.happyAttempts}
            pumpRunning={complaint.happyPumpRunning}
            visited={complaint.happyVisited}
            extraMoney={complaint.happyExtraMoney}
            satisfaction={complaint.happySatisfaction}
            remarks={complaint.happyRemarks}
            integrityReason={complaint.integrityReason}
            canHappy={user.caps.happy}
          />
        </div>
        <aside className="ticket-side">
          <section className="panel detail-card">
            <h2>Customer &amp; Location</h2>
            <dl className="info-rows">
              <div><dt>Customer</dt><dd>{complaint.customerId ? <Link href={`/customers/${complaint.customerId}`}>{complaint.customerName}</Link> : complaint.customerName} <NameReviewChip name={complaint.customerName} /></dd></div>
              <div><dt>Mobile</dt><dd><a href={`tel:${complaint.phone}`}>{complaint.phone}</a></dd></div>
              {complaint.areaName && <div><dt>Village / Post Office</dt><dd>{complaint.areaName}</dd></div>}
              {complaint.districtName && <div><dt>District</dt><dd>{canonicalDistrictName(complaint.stateName, complaint.districtName) || complaint.districtName}</dd></div>}
              {complaint.stateName && <div><dt>State</dt><dd>{complaint.stateName}</dd></div>}
              {complaint.pincode && <div><dt>Pincode</dt><dd><span className="pill info">{complaint.pincode}</span></dd></div>}
              {complaint.address && <div><dt>Address</dt><dd>{complaint.address}</dd></div>}
            </dl>
            <Customer360Modal customerId={complaint.customerId} tickets={complaint.relatedTickets} />
          </section>
          <section className="panel detail-card">
            <h2>Product &amp; Govt Portal</h2>
            <dl className="info-rows">
              <div><dt>Brand</dt><dd>{complaint.brandName || "Oswal"}</dd></div>
              {complaint.categoryName && <div><dt>Category</dt><dd>{complaint.categoryName}</dd></div>}
              <div><dt>Model</dt><dd>{complaint.assetId ? <Link href={`/assets/${complaint.assetId}`}>{complaint.productDetails}</Link> : (complaint.productDetails || "—")}</dd></div>
              {(complaint.capacityLabel || complaint.headLabel) && <div><dt>HP / Head</dt><dd>{[complaint.capacityLabel, complaint.headLabel].filter(Boolean).join(" · ")}</dd></div>}
              <div><dt>Serial</dt><dd>{complaint.serialNo ?? (complaint.serialPending ? `Pending (${complaint.missingSerialReason ?? complaint.serialUnavailableReason ?? "not captured"})` : "—")}</dd></div>
              {(complaint.warrantyLabel || complaint.asset) && <div><dt>Warranty</dt><dd>{complaint.warrantyLabel || (complaint.asset ? coverStatus(complaint.asset).warranty : "—")}</dd></div>}
              <div><dt>Portal</dt><dd>{portalLabel(complaint.portal)}</dd></div>
              {(complaint.portalNo || complaint.msedclRequestNo) && <div><dt>Portal Ticket No.</dt><dd>{complaint.portalNo || complaint.msedclRequestNo}</dd></div>}
              {complaint.saralId && <div><dt>Saral ID</dt><dd>{complaint.saralId}</dd></div>}
              {complaint.msedclConsumerNo && <div><dt>MSEDCL Consumer No.</dt><dd>{complaint.msedclConsumerNo}</dd></div>}
              {complaint.msedclSubdivision && <div><dt>Subdivision</dt><dd>{complaint.msedclSubdivision}</dd></div>}
              {complaint.problemNote && <div><dt>{isPortalTicket(complaint.portal) ? "Portal / claim notes" : "Remarks / Problem notes"}</dt><dd>{complaint.problemNote}</dd></div>}
              <div><dt>Portal Sync</dt><dd>{mismatch ? <span className="pill warn">Mismatch</span> : <span className="pill good">{complaint.portalStatus || complaint.msedclStatus || "In sync"}</span>}</dd></div>
            </dl>
          </section>
          <section className="panel detail-card">
            <h2>Assignment &amp; SLA</h2>
            <dl className="info-rows">
              <div><dt>Assigned</dt><dd>{complaint.assignedName ?? "Unassigned"}{user.caps.assign ? " · use Assign / Reassign above" : ""}</dd></div>
              {complaint.assignReason && <div><dt>Reason</dt><dd>{complaint.assignReason}</dd></div>}
              <div><dt>Pending Blocker</dt><dd><BlockerEditor complaintId={complaint.id} status={complaint.status} holdReason={complaint.holdReason} canHold={user.caps.hold} /></dd></div>
              <div><dt>Complaint Type</dt><dd>{labelOf(CALL_TYPES, complaint.callType)}</dd></div>
              <div><dt>Fault</dt><dd>{complaint.natureText || "—"}</dd></div>
              <div><dt>SLA</dt><dd>{age} days elapsed{penalty ? ` · ${penalty.remainingDays} days left` : ""}</dd></div>
              <div><dt>Penalty</dt><dd>{penalty ? `₹${penalty.penaltyRupees} accrued` : "No portal penalty"}</dd></div>
            </dl>
            {complaint.status === "PENDING_CLOSURE" && <p>Waiting for closure approval. {complaint.holdReason}</p>}
            {complaint.gpsSiteUnknown && <p>GPS was recorded. The site has no saved coordinates.</p>}
            {complaint.actualProblem && <p>Problem: {complaint.actualProblem}<br />Solution: {complaint.actualSolution}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
