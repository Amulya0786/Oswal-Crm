"use client";

import { useState } from "react";
import { labelOf, STATUSES, statusClass } from "@/lib/labels";
import { formatDay } from "@/lib/time";

type Related = {
  id: string;
  ticketNo: string;
  status: string;
  bookDate: string | Date;
  assignedName: string | null;
  natureText: string | null;
  actualProblem: string | null;
};

export function Customer360Modal({ customerId, tickets }: { customerId: string | null; tickets: Related[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="customer-360-row">
        <span>{tickets.length} past complaint{tickets.length === 1 ? "" : "s"}</span>
        <button type="button" className="btn line" onClick={() => setOpen(true)}>Customer 360°</button>
        {customerId && <a className="btn line" href={`/customers/${customerId}`}>Open customer</a>}
      </div>
      {open && (
        <div className="parser-modal" role="dialog" aria-label="Customer 360 history">
          <section className="book-card customer-360-drawer">
            <h2>Customer 360°</h2>
            {!tickets.length && <p className="muted">No earlier complaints for this customer or serial.</p>}
            <ul className="timeline">
              {tickets.map((item) => (
                <li key={item.id}>
                  <a className="mono" href={`/complaints/${item.ticketNo}`}>{item.ticketNo}</a>
                  {" "}· {formatDay(item.bookDate)} · <span className={statusClass(item.status)}>{labelOf(STATUSES, item.status)}</span>
                  <div>{item.assignedName ?? "Unassigned"} · {item.actualProblem || item.natureText || "Problem not recorded"}</div>
                </li>
              ))}
            </ul>
            <button type="button" className="btn" onClick={() => setOpen(false)}>Close</button>
          </section>
        </div>
      )}
    </>
  );
}
