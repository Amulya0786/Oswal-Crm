"use client";

import { useState } from "react";
import { formatBytes, gpsLabel, istStamp, stampLines, videoBudgetBytes, type SiteStamp } from "@/lib/site-stamp";

async function readGps(): Promise<{ lat: number | null; lng: number | null; gpsAvailable: boolean }> {
  if (!navigator.geolocation) return { lat: null, lng: null, gpsAvailable: false };
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, gpsAvailable: true }),
      () => resolve({ lat: null, lng: null, gpsAvailable: false }),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  });
}

async function stampPhoto(file: File, stamp: SiteStamp) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0);
  const lines = stampLines(stamp);
  const pad = Math.max(16, Math.round(canvas.width * 0.02));
  const size = Math.max(18, Math.round(canvas.width * 0.028));
  ctx.font = `600 ${size}px sans-serif`;
  const boxHeight = lines.length * (size + 8) + pad;
  ctx.fillStyle = "rgba(15, 31, 56, 0.72)";
  ctx.fillRect(0, canvas.height - boxHeight, canvas.width, boxHeight);
  ctx.fillStyle = "#ffffff";
  lines.forEach((line, index) => ctx.fillText(line, pad, canvas.height - boxHeight + pad + index * (size + 8)));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  return blob ? new File([blob], `${stamp.ticketNo}-site.jpg`, { type: "image/jpeg" }) : file;
}

async function compressVideo(file: File) {
  if (file.size <= videoBudgetBytes()) return file;
  const video = document.createElement("video");
  video.src = URL.createObjectURL(file);
  video.muted = true;
  await video.play().catch(() => undefined);
  const stream = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
  if (!stream || typeof MediaRecorder === "undefined") return file;
  const recorder = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/webm", videoBitsPerSecond: 450_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const done = new Promise<Blob>((resolve) => { recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" })); });
  recorder.start();
  await new Promise((resolve) => { video.onended = resolve; setTimeout(resolve, 20000); });
  recorder.stop();
  video.pause();
  const blob = await done;
  return blob.size && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, ".webm"), { type: "video/webm" }) : file;
}

export function SiteCapture({ complaintId, ticketNo, place, uploadPath = "/api/desk/media" }: { complaintId: string; ticketNo: string; place: string; uploadPath?: string }) {
  const [stamp, setStamp] = useState<SiteStamp | null>(null);
  const [preview, setPreview] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [slot, setSlot] = useState<"SITE" | "SITE_VIDEO">("SITE");
  const [message, setMessage] = useState("");

  async function prepare(next: File, kind: "SITE" | "SITE_VIDEO") {
    const gps = await readGps();
    const nextStamp: SiteStamp = { ticketNo, place, lat: gps.lat, lng: gps.lng, gpsAvailable: gps.gpsAvailable, capturedAt: istStamp() };
    const ready = kind === "SITE" ? await stampPhoto(next, nextStamp) : await compressVideo(next);
    setStamp(nextStamp);
    setSlot(kind);
    setFile(ready);
    setPreview(URL.createObjectURL(ready));
    setMessage(`${formatBytes(ready.size)} · ${gpsLabel(nextStamp.lat, nextStamp.lng)} · ${nextStamp.capturedAt}`);
  }

  async function upload() {
    if (!file) return;
    const body = new FormData();
    body.set("file", file);
    body.set("slot", slot);
    body.set("complaintId", complaintId);
    body.set("note", stamp ? `${stamp.ticketNo} · ${stamp.place} · ${gpsLabel(stamp.lat, stamp.lng)} · ${stamp.capturedAt}` : ticketNo);
    const response = await fetch(uploadPath, { method: "POST", body });
    const payload = await response.json().catch(() => ({}));
    setMessage(response.ok ? "Uploaded" : payload.error ?? "Upload failed");
  }

  return (
    <section className="panel stack">
      <h2>Site camera</h2>
      <p className="muted">Photos are stamped with ticket, village or district, GPS, and IST time before upload. If GPS is denied, the stamp says GPS unavailable.</p>
      <div className="filters">
        <label className="btn line">Capture site photo
          <input hidden type="file" accept="image/*" capture="environment" onChange={(event) => { const next = event.target.files?.[0]; if (next) void prepare(next, "SITE"); }} />
        </label>
        <label className="btn line">Record running-pump video
          <input hidden type="file" accept="video/*" capture="environment" onChange={(event) => { const next = event.target.files?.[0]; if (next) void prepare(next, "SITE_VIDEO"); }} />
        </label>
      </div>
      {stamp && <p><span className={`pill ${stamp.gpsAvailable ? "good" : "warn"}`}>{gpsLabel(stamp.lat, stamp.lng)}</span> <span className="pill info">{stamp.capturedAt}</span> <span className="pill">{stamp.place}</span></p>}
      {preview && slot === "SITE" && <img src={preview} alt="Stamped site photo preview" style={{ maxWidth: "100%", borderRadius: 8 }} />}
      {preview && slot === "SITE_VIDEO" && <video src={preview} controls style={{ maxWidth: "100%" }} />}
      {file && <button type="button" className="btn" onClick={() => void upload()}>Upload {formatBytes(file.size)}</button>}
      {message && <p>{message}</p>}
    </section>
  );
}
