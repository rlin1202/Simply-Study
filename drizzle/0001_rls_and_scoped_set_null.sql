-- 1. RLS lockdown: enabled with zero policies = default deny for every role that
--    does not own the tables (Supabase's anon and authenticated roles included).
ALTER TABLE "public"."user" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."session" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."account" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."verification" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."allowed_emails" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."user_profiles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."tasks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."task_subtasks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."tags" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."task_tags" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."calendar_sources" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."calendar_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."notes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."journal_entries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."focus_sessions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- 2. Column-scoped SET NULL (PostgreSQL 15+). Plain SET NULL on a composite key nulls
--    every referencing column, including user_id, which is NOT NULL, so deleting the
--    parent would fail. Naming the column clears only the pointer. Drizzle cannot
--    express this, so the TypeScript schema says "restrict" and this file is the truth.
ALTER TABLE "public"."tasks" DROP CONSTRAINT "tasks_source_event_fk";
--> statement-breakpoint
ALTER TABLE "public"."tasks" ADD CONSTRAINT "tasks_source_event_fk" FOREIGN KEY ("user_id","source_event_id") REFERENCES "public"."calendar_events"("user_id","id") ON DELETE SET NULL ("source_event_id");
--> statement-breakpoint
ALTER TABLE "public"."focus_sessions" DROP CONSTRAINT "focus_sessions_task_fk";
--> statement-breakpoint
ALTER TABLE "public"."focus_sessions" ADD CONSTRAINT "focus_sessions_task_fk" FOREIGN KEY ("user_id","task_id") REFERENCES "public"."tasks"("user_id","id") ON DELETE SET NULL ("task_id");
--> statement-breakpoint
ALTER TABLE "public"."journal_entries" DROP CONSTRAINT "journal_entries_task_fk";
--> statement-breakpoint
ALTER TABLE "public"."journal_entries" ADD CONSTRAINT "journal_entries_task_fk" FOREIGN KEY ("user_id","task_id") REFERENCES "public"."tasks"("user_id","id") ON DELETE SET NULL ("task_id");
--> statement-breakpoint
ALTER TABLE "public"."journal_entries" DROP CONSTRAINT "journal_entries_focus_session_fk";
--> statement-breakpoint
ALTER TABLE "public"."journal_entries" ADD CONSTRAINT "journal_entries_focus_session_fk" FOREIGN KEY ("user_id","focus_session_id") REFERENCES "public"."focus_sessions"("user_id","id") ON DELETE SET NULL ("focus_session_id");
