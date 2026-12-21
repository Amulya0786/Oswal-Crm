export const ROSTER_COLUMNS = [
  "Full Name",
  "Employee Code",
  "Designation",
  "Mobile",
  "Email",
  "Base Pincode",
  "Coverage States",
  "Coverage Districts",
  "Portals",
  "Brands",
  "Reporting Manager",
  "Auto Assign",
] as const;

export type RosterColumn = (typeof ROSTER_COLUMNS)[number];

export type RosterDraft = {
  rowNumber: number;
  name: string;
  employeeCode: string;
  designation: string;
  phone: string;
  email: string;
  pincode: string;
  coverageStates: string;
  coverageDistricts: string;
  portals: string;
  brands: string;
  managerName: string;
  autoAssign: boolean;
  errors: string[];
};

function cell(row: Record<string, unknown>, column: RosterColumn) {
  const direct = row[column];
  if (direct != null && String(direct).trim()) return String(direct).trim();
  const found = Object.entries(row).find(([key]) => key.trim().toLowerCase() === column.toLowerCase());
  return found ? String(found[1] ?? "").trim() : "";
}

export function parseRosterRow(row: Record<string, unknown>, rowNumber: number): RosterDraft {
  const draft: RosterDraft = {
    rowNumber,
    name: cell(row, "Full Name"),
    employeeCode: cell(row, "Employee Code").toUpperCase(),
    designation: cell(row, "Designation") || "Engineer",
    phone: cell(row, "Mobile").replace(/\D/g, "").replace(/^91/, "").replace(/^0/, "").slice(-10),
    email: cell(row, "Email").toLowerCase(),
    pincode: cell(row, "Base Pincode").replace(/\D/g, "").slice(0, 6),
    coverageStates: cell(row, "Coverage States"),
    coverageDistricts: cell(row, "Coverage Districts"),
    portals: cell(row, "Portals"),
    brands: cell(row, "Brands"),
    managerName: cell(row, "Reporting Manager"),
    autoAssign: !/^(no|n|false|0)$/i.test(cell(row, "Auto Assign") || "yes"),
    errors: [],
  };
  if (draft.name.length < 2) draft.errors.push("Full Name is required");
  if (!draft.employeeCode) draft.errors.push("Employee Code is required");
  if (draft.phone && !/^[6-9]\d{9}$/.test(draft.phone)) draft.errors.push("Mobile must be a 10-digit Indian number");
  if (draft.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email)) draft.errors.push("Email is not valid");
  if (draft.pincode && !/^[1-9]\d{5}$/.test(draft.pincode)) draft.errors.push("Base Pincode must be a 6-digit India Post code");
  return draft;
}

export function kindFromDesignation(designation: string) {
  const text = designation.toLowerCase();
  if (text.includes("centre") || text.includes("center") || text.includes("asc")) return "SERVICE_CENTER";
  return "ENGINEER";
}

export function roleFromDesignation(designation: string) {
  const text = designation.toLowerCase();
  if (text.includes("state head")) return "STATE_HEAD";
  if (text.includes("coordinator") || text.includes("area manager")) return "AREA_MANAGER";
  if (text.includes("centre") || text.includes("center") || text.includes("engineer") || text.includes("technician")) return "TECHNICIAN";
  return "TECHNICIAN";
}
