import { normalizeStatus } from "./labels";

/** Last 10 digits of a mobile, so +91, 91, and a trunk 0 all match the same complaint. */
export function mobileDigits(input: string | null | undefined) {
  const digits = String(input ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * A complaint is finished when the desk has closed it, marked happy calling,
 * or cancelled it. Anything else — Open, Unassigned, Assigned, In Progress,
 * Job on Hold, Pending, Pending closure, Reopened — still blocks a new booking.
 */
export function complaintIsClosed(status: string | null | undefined) {
  const raw = String(status ?? "").trim();
  if (!raw) return false;
  const normalised = normalizeStatus(raw);
  if (normalised === "CLOSED" || normalised === "CLOSED_UNVERIFIED" || normalised === "HAPPY_CALLING" || normalised === "CANCELLED") return true;
  return /^closed\b/i.test(raw);
}

export type MobileComplaintRef = {
  ticketNo: string;
  status: string;
  phone?: string | null;
};

export function openComplaintMessage(ticketNo: string) {
  return `An open complaint (${ticketNo}) already exists for this mobile number. Add a follow-up note on the existing ticket, or close it first before booking a new complaint.`;
}

export const BOOKING_BLOCKED_MESSAGE = "Booking blocked: an open complaint already exists for this mobile. Add a follow-up note above, or close it first.";
export const SERIAL_BLOCKED_MESSAGE = "Booking blocked: an open complaint already exists for this serial number. Add a follow-up note on that ticket, or close it first.";
export const BOOKING_BLOCKED_PILL = "Open complaint active — booking blocked";

export function openComplaintsForMobile(rows: MobileComplaintRef[], submittedPhone: string) {
  const key = mobileDigits(submittedPhone);
  if (!/^[6-9]\d{9}$/.test(key)) return [];
  return rows.filter((row) => {
    if (complaintIsClosed(row.status)) return false;
    if (row.phone == null || String(row.phone).trim() === "") return true;
    return mobileDigits(row.phone) === key;
  });
}

export type MobileBookingDecision =
  | { status: 201 }
  | { status: 409; error: string; open: { ticketNo: string; status: string }[] };

/**
 * Open complaints on this mobile always reject the booking.
 * Override, force, and acknowledgeDuplicate are ignored on purpose.
 */
export function decideMobileBooking(
  rows: MobileComplaintRef[],
  submittedPhone: string,
  _override?: {
    acknowledgeDuplicate?: boolean;
    duplicateOverrideReason?: string | null;
    force?: boolean;
    override?: boolean;
  } | null,
): MobileBookingDecision {
  const open = openComplaintsForMobile(rows, submittedPhone);
  if (!open.length) return { status: 201 };
  const ticketNo = open.map((row) => row.ticketNo).join(", ");
  return {
    status: 409,
    error: openComplaintMessage(ticketNo),
    open: open.map((row) => ({ ticketNo: row.ticketNo, status: row.status })),
  };
}

export function bookingUiGate(openCount: number, warningReason?: string | null) {
  if (openCount > 0) {
    return {
      blocked: true,
      showOverride: false,
      pill: BOOKING_BLOCKED_PILL,
      pillTone: "bad" as const,
      message: BOOKING_BLOCKED_MESSAGE,
    };
  }
  if (warningReason) {
    return {
      blocked: false,
      showOverride: true,
      pill: "Possible duplicate",
      pillTone: "warn" as const,
      message: null,
    };
  }
  return {
    blocked: false,
    showOverride: false,
    pill: "No open duplicate",
    pillTone: "good" as const,
    message: null,
  };
}
