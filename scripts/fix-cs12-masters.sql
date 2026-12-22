-- Idempotent CS-12 master repair.
-- Links products that have no category, and inserts missing booking faults.
-- Does not delete complaints, products, categories, or issues.
-- Safe to re-run on live defaultdb.

BEGIN;

-- Prefer the category already used on that product's complaints.
WITH ranked AS (
  SELECT
    "productId",
    "categoryId",
    ROW_NUMBER() OVER (PARTITION BY "productId" ORDER BY COUNT(*) DESC, "categoryId") AS rn
  FROM "Complaint"
  WHERE "productId" IS NOT NULL AND "categoryId" IS NOT NULL
  GROUP BY "productId", "categoryId"
)
UPDATE "Product" AS p
SET "categoryId" = ranked."categoryId"
FROM ranked
WHERE p.id = ranked."productId"
  AND ranked.rn = 1
  AND p."categoryId" IS NULL;

-- Remaining unlinked products: match the category name inside the product name.
-- Longer category names win, so "Solar panel" beats "Solar".
WITH candidates AS (
  SELECT
    p.id AS product_id,
    c.id AS category_id,
    ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY length(c.name) DESC, c.name) AS rn
  FROM "Product" p
  JOIN "Category" c
    ON p.name ILIKE '%' || c.name || '%'
    OR c.name ILIKE '%' || p.name || '%'
  WHERE p."categoryId" IS NULL
)
UPDATE "Product" AS p
SET "categoryId" = candidates.category_id
FROM candidates
WHERE p.id = candidates.product_id
  AND candidates.rn = 1
  AND p."categoryId" IS NULL;

-- Named fallbacks for imported pump models whose names do not contain the category.
UPDATE "Product" AS p
SET "categoryId" = c.id
FROM "Category" AS c
WHERE p."categoryId" IS NULL
  AND (
    (c.name ILIKE 'solar%' AND p.name ILIKE '%solar%' AND p.name NOT ILIKE '%panel%' AND p.name NOT ILIKE '%inverter%')
    OR (c.name ILIKE 'domestic%' AND (p.name ILIKE '%domestic%' OR p.name ILIKE '%mini%' OR p.name ILIKE '%submersible%' OR p.name ILIKE '%monoblock%' OR p.name ILIKE '%openwell%' OR p.name ILIKE '%agriculture%' OR p.name ILIKE '%priming%'))
    OR (c.name ILIKE 'solar' AND (p.name ILIKE '%solar%' OR p.name ILIKE '%module%' OR p.name ILIKE '%panel%'))
    OR (c.name ILIKE 'insurance%' AND p.name ILIKE '%insurance%')
    OR (c.name ILIKE 'installation%' AND p.name ILIKE '%install%')
    OR (c.name ILIKE '%wire%theft%' AND (p.name ILIKE '%wire%' OR p.name ILIKE '%cable%'))
  );

UPDATE "Product" AS p
SET "categoryId" = solar.id
FROM "Category" AS solar, "Category" AS theft
WHERE solar.name ILIKE 'solar'
  AND theft.name ILIKE 'solar-wire theft'
  AND p."categoryId" = theft.id
  AND p.name ILIKE '%solar%';

INSERT INTO "ComplaintIssue" (id, name, active, "requiresVideo", "requiresInsuranceDocs", "resolutionCodes", "updatedAt")
SELECT
  'cs12_' || md5(fault.name),
  fault.name,
  true,
  false,
  fault.insurance,
  '',
  NOW()
FROM (
  VALUES
    ('Natural Disaster Issue', true),
    ('Pumpset Theft', true),
    ('Panel Theft / Damage', true),
    ('Wire / Cable Theft', true),
    ('Lightning / Storm Damage', true),
    ('Fire Damage', true),
    ('Pipe Damaged', false),
    ('Site Not Ready', false),
    ('Civil Work Pending', false),
    ('Borewell Issue', false),
    ('Material Short / Damaged', false),
    ('Commissioning Pending', false),
    ('Complete Row Material Not Provided', false),
    ('Complete Installation not done', false),
    ('Wrong Material Provided at site', false),
    ('Head Selection Issue', false),
    ('Solar Module Damage', true),
    ('Controller Stolen', true),
    ('Wire Theft', true),
    ('Module/Panel Theft', true),
    ('Module Burnt', true)
) AS fault(name, insurance)
WHERE NOT EXISTS (
  SELECT 1 FROM "ComplaintIssue" existing WHERE lower(existing.name) = lower(fault.name)
);

INSERT INTO "Product" (id, "companyId", name, sku, "categoryId", type, active, "updatedAt")
SELECT
  'cs12_' || md5(item.sku),
  company.id,
  item.name,
  item.sku,
  category.id,
  item.type,
  true,
  NOW()
FROM (
  VALUES
    ('APP-IOT', 'Oswal Mobile App / IoT Controller', 'Mobile Application', 'PUMPS', 'MOBILE_APP'),
    ('APP-RMS', 'Solar RMS / Mobile App', 'Mobile Application', 'PUMPS', 'MOBILE_APP'),
    ('IND-MOTOR', 'Induction Motors', 'Domestic', 'PUMPS', 'MOTOR'),
    ('SOL-STRUCT', 'Solar Structure', 'Solar', 'PUMPS', 'SOLAR')
) AS item(sku, name, category, company, type)
JOIN "Company" company ON company.code = item.company
JOIN "Category" category ON lower(category.name) = lower(item.category)
WHERE NOT EXISTS (
  SELECT 1 FROM "Product" existing
  WHERE existing.sku = item.sku OR lower(existing.name) = lower(item.name)
);

COMMIT;
