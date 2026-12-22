import { prisma } from "./db";
import { HttpError } from "./http";
import { decideMobileBooking, mobileDigits, type MobileComplaintRef } from "@/lib/open-mobile";

type Sql = { $queryRaw: typeof prisma.$queryRaw };

export type MobileComplaintRow = MobileComplaintRef & {
  id: string;
  bookDate: Date;
  natureText: string | null;
  assignedName: string | null;
};

export async function complaintsForMobile(db: Sql, phoneRaw: string) {
  const phone = mobileDigits(phoneRaw);
  if (!/^[6-9]\d{9}$/.test(phone)) return [];
  return db.$queryRaw<MobileComplaintRow[]>`
    SELECT id, "ticketNo", status, phone, "bookDate", "natureText", "assignedName"
    FROM "Complaint"
    WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${phone}
    ORDER BY "bookDate" DESC
    LIMIT 40
  `;
}

/** Hard-stop. No override, force, or acknowledgeDuplicate flag can skip this. */
export async function rejectOpenMobileComplaint(db: Sql, phoneRaw: string) {
  const rows = await complaintsForMobile(db, phoneRaw);
  const decision = decideMobileBooking(rows, phoneRaw);
  if (decision.status === 409) {
    throw new HttpError(409, decision.error, {
      reason: decision.error,
      duplicates: decision.open,
      openComplaints: decision.open,
    });
  }
}
