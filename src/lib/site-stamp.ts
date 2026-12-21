export type SiteStamp = {
  ticketNo: string;
  place: string;
  lat: number | null;
  lng: number | null;
  gpsAvailable: boolean;
  capturedAt: string;
};

export function istStamp(date = new Date()) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date) + " IST";
}

export function gpsLabel(lat: number | null, lng: number | null) {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return "GPS unavailable";
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function stampLines(stamp: SiteStamp) {
  return [
    stamp.ticketNo,
    stamp.place || "Village / district not recorded",
    gpsLabel(stamp.lat, stamp.lng),
    stamp.capturedAt,
  ];
}

export function videoBudgetBytes() {
  return 8_000_000;
}

export function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}
