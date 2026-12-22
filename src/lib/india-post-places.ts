const STATE_ALIASES: Record<string, string> = {
  orissa: "Odisha",
  pondicherry: "Puducherry",
  "nct of delhi": "Delhi",
  "delhi ncr": "Delhi",
  uttaranchal: "Uttarakhand",
};

const DISTRICT_ALIASES: Record<string, Record<string, string>> = {
  maharashtra: {
    "agar malwa": "Agar Malwa",
    agarmalwa: "Agar Malwa",
    ahmadnagar: "Ahilyanagar",
    ahmednagar: "Ahilyanagar",
    ahilyanagar: "Ahilyanagar",
    aurangabad: "Chhatrapati Sambhajinagar",
    "chhatrapati sambhajinagar": "Chhatrapati Sambhajinagar",
    osmanabad: "Dharashiv",
    dharashiv: "Dharashiv",
  },
  karnataka: {
    bangalore: "Bengaluru Urban",
    "bangalore urban": "Bengaluru Urban",
    "bengaluru urban": "Bengaluru Urban",
    mysore: "Mysuru",
    mysuru: "Mysuru",
    belgaum: "Belagavi",
    belagavi: "Belagavi",
    gulbarga: "Kalaburagi",
    kalaburagi: "Kalaburagi",
  },
  haryana: {
    "charki dadri": "Charkhi Dadri",
    "charkhi dadri": "Charkhi Dadri",
  },
  punjab: {
    "sas nagar": "S.A.S. Nagar",
    "s a s nagar": "S.A.S. Nagar",
    "s.a.s nagar": "S.A.S. Nagar",
    "s.a.s. nagar": "S.A.S. Nagar",
    mohali: "S.A.S. Nagar",
  },
  "madhya pradesh": {
    "agar malwa": "Agar Malwa",
    agarmalwa: "Agar Malwa",
  },
  odisha: {
    orissa: "Odisha",
  },
};

function key(value: string | null | undefined) {
  return String(value ?? "").trim().toLowerCase().replace(/[.]/g, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ");
}

export function canonicalStateName(state: string | null | undefined) {
  const raw = String(state ?? "").trim();
  if (!raw) return "";
  return STATE_ALIASES[key(raw)] ?? raw;
}

export function canonicalDistrictName(state: string | null | undefined, district: string | null | undefined) {
  const raw = String(district ?? "").trim();
  if (!raw) return "";
  const stateKey = key(canonicalStateName(state));
  return DISTRICT_ALIASES[stateKey]?.[key(raw)] ?? raw;
}

export function districtCoverageKey(state: string | null | undefined, district: string | null | undefined) {
  const name = canonicalDistrictName(state, district) || String(district ?? "").trim();
  if (!name) return "";
  return `${String(state ?? "").trim()}|${name}`;
}

export function sameCanonicalDistrict(
  state: string | null | undefined,
  left: string | null | undefined,
  right: string | null | undefined,
) {
  const a = canonicalDistrictName(state, left);
  const b = canonicalDistrictName(state, right);
  return Boolean(a && b && key(a) === key(b));
}

export function districtAliasNames(state: string | null | undefined, district: string | null | undefined) {
  const canonical = canonicalDistrictName(state, district);
  const stateKey = key(canonicalStateName(state));
  const names = new Set<string>([canonical, String(district ?? "").trim()].filter(Boolean));
  for (const [alias, target] of Object.entries(DISTRICT_ALIASES[stateKey] ?? {})) {
    if (key(target) === key(canonical)) names.add(alias);
  }
  return [...names];
}
