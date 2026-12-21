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

export async function lookupPincode(code: string, fetcher: typeof fetch = fetch): Promise<PincodeHit | null> {
  if (!/^[1-9]\d{5}$/.test(code)) return null;
  const bundled = lookupBundled(code);
  if (bundled) return bundled;
  const cached = await readCache(code);
  if (cached) return cached;
  try {
    const live = await fetchLivePincode(code, fetcher);
    if (live) await writeCache(live);
    return live;
  } catch {
    return null;
  }
}

export async function reversePincodes(state: string, district: string) {
  return reverseLookup(state, district);
}

export async function ensurePlace(hit: PincodeHit) {
  const state = await prisma.state.findFirst({ where: { name: { equals: hit.state, mode: "insensitive" } } })
    ?? await prisma.state.create({ data: { name: hit.state } });
  const district = await prisma.district.findFirst({ where: { stateId: state.id, name: { equals: hit.district, mode: "insensitive" } } })
    ?? await prisma.district.create({ data: { name: hit.district, stateId: state.id } });
  return { stateId: state.id, districtId: district.id, state: state.name, district: district.name };
}

export async function ensureOfficialStates() {
  const { officialStates } = await import("@/lib/pincode-index");
  for (const name of officialStates()) {
    const existing = await prisma.state.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
    if (!existing) await prisma.state.create({ data: { name } });
  }
}
