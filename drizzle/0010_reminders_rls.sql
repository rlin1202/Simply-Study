-- Same lockdown as every other table: RLS on, zero policies. Drizzle's schema does not show it.
ALTER TABLE "public"."reminders" ENABLE ROW LEVEL SECURITY;
