import bcrypt from "bcryptjs";
import { prisma } from "./db";

const LOGIN = "admin";
const NAME = "Admin";
const PASSWORD = "Admin";

/** Temporary desk login requested for live testing. Normal password changes still require 10 characters. */
export async function ensureTemporaryAdmin() {
  const companies = await prisma.company.findMany({ select: { id: true } });
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const existing = await prisma.user.findUnique({ where: { email: LOGIN }, select: { id: true } });
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: NAME,
          passwordHash,
          role: "ADMIN",
          active: true,
          mustChangePassword: false,
          failedLogins: 0,
          lockedUntil: null,
        },
      })
    : await prisma.user.create({
        data: {
          name: NAME,
          email: LOGIN,
          passwordHash,
          role: "ADMIN",
          active: true,
          mustChangePassword: false,
        },
      });
  for (const company of companies) {
    await prisma.userCompany.upsert({
      where: { userId_companyId: { userId: user.id, companyId: company.id } },
      create: { userId: user.id, companyId: company.id },
      update: {},
    });
  }
}
