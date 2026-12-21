-- Additive: store the warranty text typed or confirmed while booking.
ALTER TABLE "Complaint" ADD COLUMN IF NOT EXISTS "warrantyLabel" TEXT;
