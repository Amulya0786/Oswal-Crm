import Link from "next/link";
import { ReferenceLoad } from "@/components/reference-load";
import { PincodeDirectory } from "@/components/pincode-directory";
import { getScope } from "@/server/auth";

export const metadata = { title: "Masters" };

const KEPT = [
  ["engineers", "Field Staff & Engineers"],
  ["centres", "Service Centres / ASC"],
  ["products", "Products & Pump Models"],
  ["customers", "Customers / Beneficiaries"],
  ["issues", "Fault Categories & Resolutions"],
  ["portals", "Govt Portals & SLA Rules"],
  ["brands", "Brands"],
  ["categories", "Categories"],
  ["holds", "Hold Status"],
] as const;

export default async function MastersPage() {
  const { user } = await getScope();
  const admin = Boolean(user?.caps.masterWrite);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Masters</h1>
          <p className="muted">Staff roster, service centres, products, customers, faults, and portal SLA rules.</p>
        </div>
      </div>
      <PincodeDirectory />
      {admin && <ReferenceLoad />}
      <div className="cards">
        {KEPT.map(([key, title]) => (
          <Link key={key} className="master-card" href={`/masters/${key}`}><b>{title}</b></Link>
        ))}
      </div>
    </div>
  );
}
