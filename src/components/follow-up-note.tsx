"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { showToast } from "@/components/toast";

const TAGS = ["Customer called", "Waiting for spare", "Engineer visited", "Need site video", "Portal update"];

export function FollowUpNote({ complaintId, canNote }: { complaintId: string; canNote: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!canNote) return null;
  return (
    <section className="panel detail-card follow-note-card">
      <h2>Add Follow-up Note</h2>
      <textarea aria-label="Follow-up note" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Write the follow-up note" />
      <div className="note-tags">
        {TAGS.map((tag) => <button type="button" key={tag} className="chip" onClick={() => setNote((current) => current ? `${current} · ${tag}` : tag)}>{tag}</button>)}
      </div>
      <button type="button" className="btn" disabled={busy || !note.trim()} onClick={async () => {
        setBusy(true);
        const response = await fetch(`/api/desk/complaints/${complaintId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "note", note }) });
        const body = await response.json();
        setBusy(false);
        if (!response.ok) {
          showToast(body.error ?? "Could not save the note");
          return;
        }
        setNote("");
        showToast("Note saved to the timeline");
        router.refresh();
      }}>{busy ? "Saving…" : "Save Note"}</button>
    </section>
  );
}
