import { redirect } from "next/navigation";
import { getScope } from "@/server/auth";
import { prisma } from "@/server/db";
import { BookForm } from "@/components/book-form";
import { ensureOfficialStates } from "@/server/pincode";
import { canAssignOnDesk } from "@/lib/book-hygiene";

export const metadata = { title: "Book complaint" };

export default async function BookPage() {
  const { user, scope } = await getScope();
  if (!user) return null;
  if (!user.caps.book) redirect("/complaints");
  const companyIds = user.role === "ADMIN" ? undefined : user.companyIds;
  const companyFilter = companyIds ? { companyId: { in: companyIds } } : {};
  await ensureOfficialStates();
  const [companies, categories, states, districts, products, brands, issues, engineers] = await Promise.all([
    prisma.company.findMany({ where: user.role === "ADMIN" ? { active: true } : { id: { in: user.companyIds } }, orderBy: { code: "asc" } }),
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, companyCode: true } }),
    prisma.state.findMany({ orderBy: { name: "asc" } }),
    prisma.district.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, stateId: true } }),
    prisma.product.findMany({
      where: { active: true, ...companyFilter },
      orderBy: { name: "asc" },
      select: { id: true, name: true, companyId: true, categoryId: true, warrantyMonths: true, hp: { select: { label: true } }, pumpHead: { select: { label: true } } },
    }),
    prisma.brand.findMany({ where: { ...companyFilter, ...(user.role === "OEM_PARTNER" ? { id: { in: user.brandIds.length ? user.brandIds : ["none"] } } : {}) }, orderBy: { name: "asc" } }),
    prisma.complaintIssue.findMany({ orderBy: { name: "asc" } }),
    canAssignOnDesk(user.role)
      ? prisma.engineer.findMany({ where: { active: true, ...companyFilter }, orderBy: { name: "asc" }, select: { id: true, name: true, companyId: true } })
      : Promise.resolve([]),
  ]);
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Book Complaint</h1>
          <p className="muted">Customer, product, portal, and complaint details on one page.</p>
        </div>
      </div>
      <BookForm
        options={{
          companies,
          categories,
          states,
          districts,
          areas: [],
          pincodes: [],
          products: products.map((product) => ({
            id: product.id,
            name: product.name,
            companyId: product.companyId,
            categoryId: product.categoryId,
            hpLabel: product.hp?.label ?? "",
            headLabel: product.pumpHead?.label ?? "",
            warrantyMonths: product.warrantyMonths,
          })),
          engineers,
          brands,
          issues,
          role: user.role,
        }}
        scope={scope}
      />
    </div>
  );
}
