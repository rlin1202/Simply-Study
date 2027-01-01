ALTER TABLE "user_profiles" ADD COLUMN "focus_work_minutes" integer DEFAULT 25 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "focus_break_minutes" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "focus_long_break_minutes" integer DEFAULT 15;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD COLUMN "planned_long_break_minutes" integer;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD COLUMN "completed_work_phases" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD COLUMN "last_active_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "focus_sessions_started_idx" ON "focus_sessions" USING btree ("user_id","started_at","id");--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_focus_work_minutes_check" CHECK ("user_profiles"."focus_work_minutes" BETWEEN 5 AND 90);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_focus_break_minutes_check" CHECK ("user_profiles"."focus_break_minutes" BETWEEN 1 AND 30);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_focus_long_break_minutes_check" CHECK ("user_profiles"."focus_long_break_minutes" BETWEEN 5 AND 60);--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_planned_long_break_minutes_check" CHECK ("focus_sessions"."planned_long_break_minutes" BETWEEN 5 AND 60);--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_completed_work_phases_check" CHECK ("focus_sessions"."completed_work_phases" >= 0);--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_last_active_at_check" CHECK (("focus_sessions"."mode" = 'flowtime') = ("focus_sessions"."last_active_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_flowtime_has_no_plan_check" CHECK ("focus_sessions"."mode" <> 'flowtime' OR num_nonnulls("focus_sessions"."planned_work_minutes", "focus_sessions"."planned_break_minutes", "focus_sessions"."planned_long_break_minutes") = 0);