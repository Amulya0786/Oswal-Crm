import { prisma } from "./db";
import { directoryStats, lookupBundled, parsePostalPayload, reverseLookup, type PincodeHit } from "@/lib/pincode-index";

const memory = new Map<string, PincodeHit>();

export function pincodeStatus() {
  return { ...directoryStats(), cached: memory.size, liveFallback: "https://api.postalpincode.in/pincode/{code}" };
}

async function readCache(code: string): Promise<PincodeHit | null> {
  const hit = memory.get(code);
  if (hit) return { ...hit, source: "cache" };
  const saved = await prisma.appSetting.findUnique({ where: { key: `pincode:${code}` } }).catch(() => null);
  if (!saved) return null;
  try {
    const parsed = JSON.parse(saved.value) as PincodeHit;
    memory.set(code, parsed);
    return { ...parsed, source: "cache" };
  } catch {
    return null;
  }
}

async function writeCache(hit: PincodeHit) {
  memory.set(hit.code, hit);
  await prisma.appSetting.upsert({
    where: { key: `pincode:${hit.code}` },
    create: { key: `pincode:${hit.code}`, value: JSON.stringify(hit) },
    update: { value: JSON.stringify(hit) },
  }).catch(() => undefined);
}

export async function fetchLivePincode(code: string, fetcher: typeof fetch = fetch): Promise<PincodeHit | null> {
  const response = await fetcher(`https://api.postalpincode.in/pincode/${code}`, { signal: AbortSignal.timeout(3000) });
  if (!response.ok) return null;
  return parsePostalPayload(code, await response.json());
}

export async function lookupPincodeFromDb(code: string): Promise<PincodeHit | null> {
  if (!/^[1-9]\d{5}$/.test(code)) return null;
  const row = await prisma.pincode.findUnique({
    where: { code },
    include: {
      district: { include: { state: true } },
      area: true,
      block: true,
    },
  }).catch(() => null);
  if (!row?.district?.state) return null;
  const offices = row.area?.name ? [row.area.name] : [];
  return {
    code,
    state: row.district.state.name,
    district: row.district.name,
    taluka: row.block?.name || row.district.name,
    offices,
    source: "database",
  };
}

/** India Post rows in PostgreSQL win. The bundled map is only a last resort after the live API. */
export function preferPincodeHit(database: PincodeHit | null, live: PincodeHit | null, bundled: PincodeHit | null) {
  return database ?? live ?? bundled ?? null;
}

export async function lookupPincode(code: string, fetcher: typeof fetch = fetch): Promise<PincodeHit | null> {
  if (!/^[1-9]\d{5}$/.test(code)) return null;
  const database = await lookupPincodeFromDb(code);
  if (database) return database;
  const cached = await readCache(code);
  if (cached) return cached;
  try {
    const live = await fetchLivePincode(code, fetcher);
    if (live) {
      await writeCache(live);
      return live;
    }
  } catch {
    // Live India Post is optional. A stale bundled row is used only when both DB and live miss.
  }
  return preferPincodeHit(null, null, lookupBundled(code));
}

export async function reversePincodes(state: string, district: string) {
  const rows = await prisma.pincode.findMany({
    where: {
      district: {
        active: true,
        ...(district ? { name: { equals: district, mode: "insensitive" as const } } : {}),
        ...(state ? { state: { name: { equals: state, mode: "insensitive" as const } } } : {}),
      },
    },
    include: { district: { include: { state: true } }, area: true, block: true },
    orderBy: { code: "asc" },
    take: 40,
  }).catch(() => []);
  if (rows.length) {
    return rows.map((row) => ({
      code: row.code,
      state: row.district.state.name,
      district: row.district.name,
      taluka: row.block?.name || row.district.name,
      offices: row.area?.name ? [row.area.name] : [],
      source: "database" as const,
    }));
  }
  return reverseLookup(state, district);
}

export async function ensurePlace(hit: PincodeHit) {
  const state = await prisma.state.findFirst({ where: { name: { equals: hit.state, mode: "insensitive" } } })
    ?? await prisma.state.create({ data: { name: hit.state } });
  const { canonicalDistrictName, districtAliasNames } = await import("@/lib/india-post-places");
  const canonical = canonicalDistrictName(state.name, hit.district) || hit.district;
  const aliases = districtAliasNames(state.name, canonical);
  const district = await prisma.district.findFirst({
    where: { stateId: state.id, OR: aliases.map((name) => ({ name: { equals: name, mode: "insensitive" as const } })) },
    orderBy: { name: "asc" },
  }) ?? await prisma.district.create({ data: { name: canonical, stateId: state.id } });
  return { stateId: state.id, districtId: district.id, state: state.name, district: district.name };
}

export async function ensureOfficialStates() {
  const { officialStates } = await import("@/lib/pincode-index");
  for (const name of officialStates()) {
    const existing = await prisma.state.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
    if (!existing) await prisma.state.create({ data: { name } });
  }
}
