"use client";

import { useMemo, useState } from "react";
import { orderTechnicians, type TechnicianOption } from "@/lib/technician-picker";

export function TechnicianPicker({
  engineers,
  complaint,
  name = "engineerId",
  onPick,
}: {
  engineers: TechnicianOption[];
  complaint: { stateId?: string | null; stateIds?: string[]; districtId?: string | null; districtName?: string | null; stateName?: string | null };
  name?: string;
  onPick?: (engineerId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const rows = useMemo(() => orderTechnicians(engineers, complaint, query), [engineers, complaint, query]);
  return (
    <div className="technician-picker">
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search technician or district"
        aria-label="Search technician or district"
      />
      <input type="hidden" name={name} value={picked} />
      <div className="technician-picker-list" role="listbox" aria-label="Technicians in this state">
        {!rows.length && <p className="muted">No technician in this state.</p>}
        {rows.map((engineer) => (
          <button
            key={engineer.id}
            type="button"
            role="option"
            aria-selected={picked === engineer.id}
            className={picked === engineer.id ? "active" : ""}
            onClick={() => {
              setPicked(engineer.id);
              onPick?.(engineer.id);
            }}
          >
            <span>{engineer.name}</span>
            <span className="muted">{engineer.districtName || "District not set"}</span>
            {engineer.sameDistrict && <span className="same-district">Same District</span>}
            <span className="workload">{engineer.openCount} open</span>
          </button>
        ))}
      </div>
    </div>
  );
}
