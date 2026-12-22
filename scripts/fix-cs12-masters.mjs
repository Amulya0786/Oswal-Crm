import { PrismaClient } from "@prisma/client";
import { runtimeDatabaseUrl } from "./db-url.mjs";

const FAULTS = [
  "Natural Disaster Issue",
  "Pumpset Theft",
  "Panel Theft / Damage",
  "Wire / Cable Theft",
  "Lightning / Storm Damage",
  "Fire Damage",
  "Pipe Damaged",
  "Site Not Ready",
  "Civil Work Pending",
  "Borewell Issue",
  "Material Short / Damaged",
  "Commissioning Pending",
];

function nameMatches(productName, categoryName) {
  const product = productName.trim().toLowerCase();
  const category = categoryName.trim().toLowerCase();
  if (!product || !category) return false;
  if (product.includes(category) || category.includes(product)) return true;
  if (category.startsWith("solar") && product.includes("solar") && !product.includes("panel") && !product.includes("inverter")) return true;
  if (category.startsWith("domestic") && /(domestic|mini|submersible|monoblock|openwell|agriculture|priming)/.test(product)) return true;
  if ((category === "solar" || category.startsWith("solar panel")) && /(module|panel)/.test(product)) return true;
  if (category.includes("wire") && /(wire|cable)/.test(product)) return true;
  if (category.startsWith("insurance") && product.includes("insurance")) return true;
  if (category.startsWith("installation") && product.includes("install")) return true;
  return false;
}

/** Link uncategorised products and insert missing faults. Never deletes rows. */
export async function fixCs12Masters(prisma) {
  const [products, categories, companies] = await Promise.all([
    prisma.product.findMany({ where: { categoryId: null }, select: { id: true, name: true, companyId: true, sku: true } }),
    prisma.category.findMany({ select: { id: true, name: true, companyCode: true } }),
    prisma.company.findMany({ select: { id: true, code: true } }),
  ]);
  const companyByCode = new Map(companies.map((row) => [row.code, row.id]));
  let linked = 0;
  for (const product of products) {
    const votes = await prisma.complaint.groupBy({
      by: ["categoryId"],
      where: { productId: product.id, categoryId: { not: null } },
      _count: { categoryId: true },
      orderBy: { _count: { categoryId: "desc" } },
      take: 1,
    });
    const named = categories.filter((row) => nameMatches(product.name, row.name)).sort((a, b) => b.name.length - a.name.length);
    const solar = categories.find((row) => row.name.toLowerCase() === "solar");
    let category = product.name.toLowerCase().includes("solar") && solar ? solar : named[0];
    if (!category && votes[0]?.categoryId) category = categories.find((row) => row.id === votes[0].categoryId);
    if (!category) continue;
    const companyId = companyByCode.get(category.companyCode) ?? product.companyId;
    const clash = companyId !== product.companyId
      ? await prisma.product.findUnique({ where: { companyId_sku: { companyId, sku: product.sku } }, select: { id: true } })
      : null;
    await prisma.product.update({
      where: { id: product.id },
      data: { categoryId: category.id, ...(clash ? {} : { companyId }) },
    });
    linked += 1;
  }
  const solarCategory = categories.find((row) => row.name.toLowerCase() === "solar");
  const wireTheft = categories.find((row) => row.name.toLowerCase() === "solar-wire theft");
  if (solarCategory && wireTheft) {
    const misplaced = await prisma.product.findMany({
      where: { categoryId: wireTheft.id, name: { contains: "solar", mode: "insensitive" } },
      select: { id: true },
    });
    for (const product of misplaced) {
      await prisma.product.update({ where: { id: product.id }, data: { categoryId: solarCategory.id } });
      linked += 1;
    }
  }
  let faults = 0;
  for (const name of FAULTS) {
    const existing = await prisma.complaintIssue.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
    if (existing) continue;
    await prisma.complaintIssue.create({ data: { name } });
    faults += 1;
  }
  const unlinked = await prisma.product.count({ where: { categoryId: null } });
  return { linked, faults, unlinked };
}

const invokedDirectly = process.argv[1] && process.argv[1].endsWith("fix-cs12-masters.mjs");
if (invokedDirectly) {
  const databaseUrl = runtimeDatabaseUrl(process.env.DATABASE_URL);
  const prisma = new PrismaClient(databaseUrl ? { datasources: { db: { url: databaseUrl } } } : undefined);
  try {
    const result = await fixCs12Masters(prisma);
    console.log(`CS-12 masters updated. Linked ${result.linked} products, added ${result.faults} faults, ${result.unlinked} products still unlinked.`);
  } finally {
    await prisma.$disconnect();
  }
}
