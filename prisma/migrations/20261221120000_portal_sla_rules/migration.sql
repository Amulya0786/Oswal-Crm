CREATE TABLE IF NOT EXISTS "PortalSlaRule" (
    "id" TEXT NOT NULL,
    "portal" TEXT NOT NULL,
    "stateName" TEXT NOT NULL DEFAULT '',
    "slaDays" INTEGER NOT NULL DEFAULT 7,
    "graceDays" INTEGER NOT NULL DEFAULT 2,
    "approachDays" INTEGER NOT NULL DEFAULT 2,
    "penaltyPerDay" INTEGER NOT NULL DEFAULT 100,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PortalSlaRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PortalSlaRule_portal_stateName_key" ON "PortalSlaRule"("portal", "stateName");

INSERT INTO "PortalSlaRule" ("id", "portal", "stateName", "slaDays", "graceDays", "approachDays", "penaltyPerDay", "updatedAt")
VALUES
  ('rule_msedcl', 'MSEDCL', '', 7, 2, 2, 100, CURRENT_TIMESTAMP),
  ('rule_hareda', 'HAREDA', '', 7, 2, 2, 100, CURRENT_TIMESTAMP),
  ('rule_meda', 'MEDA', '', 7, 2, 2, 100, CURRENT_TIMESTAMP),
  ('rule_kusum_rj', 'PM_KUSUM', 'Rajasthan', 7, 2, 2, 100, CURRENT_TIMESTAMP)
ON CONFLICT ("portal", "stateName") DO NOTHING;
