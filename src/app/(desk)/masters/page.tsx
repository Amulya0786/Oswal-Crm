import Link from "next/link";
import { ReferenceLoad } from "@/components/reference-load";

export const metadata = { title: "Masters" };

const KEPT = [
  ["states", "States"],
  ["districts", "City / District"],
  ["products", "Products"],
  ["brands", "Brands"],
  ["categories", "Categories"],
  ["customers", "Customers / Beneficiaries"],
  ["engineers", "Engineers / Service Centres"],
  ["schemes", "Schemes / Govt Portals"],
  ["issues", "Fault Category"],
  ["solutions", "Resolution Code"],
  ["holds", "Hold Status"],
] as const;

export default function MastersPage() {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Masters</h1>
          <p className="muted">Service-desk reference data. Product HP and pump head stay on the product record.</p>
        </div>
      </div>
      <ReferenceLoad />
      <div className="cards">
        {KEPT.map(([key, title]) => (
          <Link key={key} className="master-card" href={`/masters/${key}`}><b>{title}</b></Link>
        ))}
      </div>
    </div>
  );
}
