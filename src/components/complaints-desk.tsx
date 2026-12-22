"use client";

import { createContext, useContext, useState } from "react";
import { SplitReview } from "@/components/split-review";
import type { ListRow } from "@/server/query";

const SplitContext = createContext<{ split: boolean; setSplit: (value: boolean | ((current: boolean) => boolean)) => void } | null>(null);

export function ComplaintsDesk({ rows, children }: { rows: ListRow[]; children: React.ReactNode }) {
  const [split, setSplit] = useState(false);
  return (
    <SplitContext.Provider value={{ split, setSplit }}>
      <section className="complaints-workspace">{children}</section>
      <SplitReview rows={rows} open={split} hideToggle />
    </SplitContext.Provider>
  );
}

export function SplitToggle() {
  const ctx = useContext(SplitContext);
  if (!ctx) return null;
  return (
    <button type="button" className={`split-toggle desk-action ${ctx.split ? "on" : ""}`} onClick={() => ctx.setSplit((value) => !value)}>
      {ctx.split ? "Close split" : "Split-Screen"}
    </button>
  );
}
