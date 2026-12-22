"use client";

import { useRouter } from "next/navigation";

export function CompanyScopeBanner({ label, canReset }: { label: string; canReset: boolean }) {
  const router = useRouter();
  if (!canReset) return null;
  return (
    <div className="company-scope-banner" role="status">
      <span>Viewing: {label} only</span>
      <button
        type="button"
        className="company-scope-reset"
        onClick={async () => {
          await fetch("/api/company", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId: "all" }) });
          router.refresh();
        }}
      >
        Show All Companies
      </button>
    </div>
  );
}
