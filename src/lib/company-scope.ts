export type CompanyTheme = "all" | "pumps" | "solar";

export type ScopeUser = {
  companyIds: string[];
  companies?: { id: string; code?: string; shortName?: string; name?: string }[];
  caps?: { allCompanies?: boolean };
};

export function canSelectAllCompanies(user: ScopeUser) {
  return Boolean(user.caps?.allCompanies) || user.companyIds.length > 1;
}

export function defaultCompanyScope(user: ScopeUser) {
  if (canSelectAllCompanies(user)) return "all";
  return user.companyIds[0] ?? "all";
}

export function resolveCompanyScope(user: ScopeUser, cookie: string | null | undefined) {
  if (cookie === "all" && canSelectAllCompanies(user)) return "all";
  if (cookie && user.companyIds.includes(cookie)) return cookie;
  return defaultCompanyScope(user);
}

export function companySelectionAllowed(user: ScopeUser, companyId: string) {
  if (companyId === "all") return canSelectAllCompanies(user);
  return user.companyIds.includes(companyId);
}

export function companyTheme(scope: string, companies: { id: string; code?: string }[] = []): CompanyTheme {
  if (scope === "all") return "all";
  const code = companies.find((company) => company.id === scope)?.code?.toUpperCase() ?? "";
  return code === "SOLAR" ? "solar" : "pumps";
}

export function companyScopeLabel(scope: string, companies: { id: string; shortName?: string; name?: string }[] = []) {
  if (scope === "all") return "All Companies";
  const company = companies.find((row) => row.id === scope);
  return company?.shortName || company?.name || "Company";
}
