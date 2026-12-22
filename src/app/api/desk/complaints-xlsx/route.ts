import ExcelJS from "exceljs";
import { getScope } from "@/server/auth";
import { listComplaints } from "@/server/query";
import { filtersFromRecord } from "@/server/scope";

export async function GET(req: Request) {
  const { user, scope } = await getScope();
  if (!user?.caps.export) return Response.json({ error: "You cannot export" }, { status: 403 });
  const url = new URL(req.url);
  const filters = filtersFromRecord(Object.fromEntries(url.searchParams.entries()));
  const rows = [];
  let page = 1;
  let total = 0;
  do {
    const data = await listComplaints(user, scope, { ...filters, page, pageSize: 500, cursor: undefined });
    rows.push(...data.rows);
    total = data.total || rows.length;
    page += 1;
  } while (rows.length < total && page < 40);
  const book = new ExcelJS.Workbook();
  const summary = book.addWorksheet("State and status");
  summary.addRow(["State", "Status", "Tickets"]);
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = `${row.stateName ?? "Unknown"}|${row.status}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of counts) {
    const [state, status] = key.split("|");
    summary.addRow([state, status, count]);
  }
  const tickets = book.addWorksheet("Tickets");
  tickets.addRow(["Ticket", "Customer", "Mobile", "District", "State", "Product", "Fault", "Status", "Assigned", "Age", "Penalty"]);
  for (const row of rows) {
    tickets.addRow([row.ticketNo, row.customerName, row.phone, row.districtName, row.stateName, row.productDetails, row.natureText, row.status, row.assignedName, row.ageDays, row.penaltyRupees]);
  }
  const bytes = await book.xlsx.writeBuffer();
  return new Response(bytes, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=complaints.xlsx" } });
}
