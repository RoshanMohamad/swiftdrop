-- Allow intra-district (same-zone) delivery pricing rules (e.g., Kandy -> Kandy).
ALTER TABLE "price_versions" DROP CONSTRAINT IF EXISTS "price_versions_distinct_zones_check";
