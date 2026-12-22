import directory from "@/data/pincodes.json";

export type PincodeHit = {
  code: string;
  state: string;
  district: string;
  taluka: string;
  offices: string[];
  source: "database" | "directory" | "cache" | "live";
};

type Row = [string, string, string, string[]];

const INDEX = directory as unknown as Record<string, Row>;

export function directoryStats() {
  const states = new Set<string>();
  const districts = new Set<string>();
  for (const row of Object.values(INDEX)) {
    states.add(row[0]);
    districts.add(`${row[0]}|${row[1]}`);
  }
  return { pincodes: Object.keys(INDEX).length, states: states.size, districts: districts.size };
}

export function officialStates() {
  return [...new Set(Object.values(INDEX).map((row) => row[0]))].sort((a, b) => a.localeCompare(b));
}

export function officialDistricts(state: string) {
  const wanted = state.trim().toLowerCase();
  const names = new Set<string>();
  for (const row of Object.values(INDEX)) {
    if (row[0].toLowerCase() === wanted) names.add(row[1]);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function lookupBundled(code: string): PincodeHit | null {
  const row = INDEX[code];
  if (!row) return null;
  return { code, state: row[0], district: row[1], taluka: row[2], offices: row[3] ?? [], source: "directory" };
}

export function reverseLookup(state: string, district: string, limit = 40) {
  const stateName = state.trim().toLowerCase();
  const districtName = district.trim().toLowerCase();
  const rows: PincodeHit[] = [];
  for (const [code, row] of Object.entries(INDEX)) {
    if (stateName && row[0].toLowerCase() !== stateName) continue;
    if (districtName && row[1].toLowerCase() !== districtName) continue;
    rows.push({ code, state: row[0], district: row[1], taluka: row[2], offices: row[3] ?? [], source: "directory" });
    if (rows.length >= limit) break;
  }
  return rows;
}

export function parsePostalPayload(code: string, payload: unknown): PincodeHit | null {
  const first = Array.isArray(payload) ? payload[0] as { Status?: string; PostOffice?: { Name?: string; State?: string; District?: string; Block?: string }[] } : null;
  const offices = first?.PostOffice ?? [];
  const head = offices[0];
  if (!head?.State || !head.District) return null;
  return {
    code,
    state: head.State,
    district: head.District,
    taluka: head.Block && head.Block !== "NA" ? head.Block : head.District,
    offices: offices.map((office) => office.Name ?? "").filter(Boolean).slice(0, 12),
    source: "live",
  };
}
