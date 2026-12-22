"use client";

export function SyncStatus({ online, queued, syncing }: { online: boolean; queued: number; syncing: boolean }) {
  const label = syncing ? "Syncing..." : !online ? `Offline · ${queued} updates queued` : queued ? `Online · ${queued} updates queued` : "All synced";
  const tone = syncing ? "info" : !online || queued ? "warn" : "good";
  return <div className={`banner sync-bar`} role="status"><span className={`pill ${tone}`}>{label}</span></div>;
}
