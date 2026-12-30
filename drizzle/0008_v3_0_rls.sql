-- Same lockdown as every other table: RLS on, zero policies. Drizzle's schema does not show it.
ALTER TABLE "public"."reminder_emails" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."task_do_blocks" ENABLE ROW LEVEL SECURITY;
