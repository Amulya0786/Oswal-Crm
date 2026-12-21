import { redirect } from "next/navigation";

export default async function ReconciliationRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const portal = typeof sp.portal === "string" ? `&portal=${encodeURIComponent(sp.portal)}` : "";
  redirect(`/reports/portal-penalty?tab=reconciliation${portal}`);
}
