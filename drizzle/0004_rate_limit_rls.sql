-- Same lockdown as every other table: RLS on, zero policies. Drizzle's schema does not show it.
ALTER TABLE "public"."rate_limit" ENABLE ROW LEVEL SECURITY;
