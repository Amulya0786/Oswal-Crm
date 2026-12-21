"use client";

import { useParams } from "next/navigation";
import { CustomersMaster, IssuesMaster, PortalsMaster, ProductsMaster, StaffMaster } from "@/components/masters-hub";
import GenericMasterPage from "@/components/generic-master";

export default function MasterDetailPage() {
  const params = useParams<{ key: string }>();
  if (params.key === "engineers") return <StaffMaster />;
  if (params.key === "centres") return <StaffMaster centres />;
  if (params.key === "customers") return <CustomersMaster />;
  if (params.key === "issues") return <IssuesMaster />;
  if (params.key === "portals") return <PortalsMaster />;
  if (params.key === "products") return <ProductsMaster />;
  return <GenericMasterPage />;
}
