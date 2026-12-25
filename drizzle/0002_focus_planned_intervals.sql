ALTER TABLE "focus_sessions" ALTER COLUMN "planned_work_minutes" SET DEFAULT 25;--> statement-breakpoint
ALTER TABLE "focus_sessions" ALTER COLUMN "planned_break_minutes" SET DEFAULT 5;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_planned_work_minutes_check" CHECK ("focus_sessions"."planned_work_minutes" BETWEEN 5 AND 90);--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_planned_break_minutes_check" CHECK ("focus_sessions"."planned_break_minutes" BETWEEN 1 AND 30);--> statement-breakpoint
CREATE INDEX "tasks_user_due_date_idx" ON "tasks" USING btree ("user_id","due_date") WHERE "tasks"."due_date" IS NOT NULL;