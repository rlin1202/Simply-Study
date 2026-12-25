CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"account_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_provider_id_account_id_unique" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "allowed_emails" (
	"email" text PRIMARY KEY NOT NULL,
	"invited_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "allowed_emails_email_lowercase_check" CHECK ("allowed_emails"."email" = lower("allowed_emails"."email"))
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"role" text DEFAULT 'student' NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"display_name" text,
	CONSTRAINT "user_profiles_role_check" CHECK ("user_profiles"."role" IN ('student', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"calendar_source_id" uuid NOT NULL,
	"ics_uid" text,
	"recurrence_id" text DEFAULT '' NOT NULL,
	"master_event_id" uuid,
	"title" text NOT NULL,
	"description" text,
	"url" text,
	"is_all_day" boolean NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"start_date" date,
	"end_date" date,
	"timezone" text,
	"rrule" text,
	"rrule_until_at" timestamp with time zone,
	"exdates" text[] DEFAULT '{}' NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "calendar_events_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "calendar_events_url_check" CHECK ("calendar_events"."url" IS NULL OR "calendar_events"."url" ~* '^https?://'),
	CONSTRAINT "calendar_events_all_day_or_timed_check" CHECK (("calendar_events"."is_all_day" AND "calendar_events"."start_date" IS NOT NULL AND "calendar_events"."end_date" IS NOT NULL AND "calendar_events"."starts_at" IS NULL AND "calendar_events"."ends_at" IS NULL) OR (NOT "calendar_events"."is_all_day" AND "calendar_events"."starts_at" IS NOT NULL AND "calendar_events"."ends_at" IS NOT NULL AND "calendar_events"."start_date" IS NULL AND "calendar_events"."end_date" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "calendar_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"color_token" text NOT NULL,
	"is_visible" boolean DEFAULT true NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "calendar_sources_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "calendar_sources_kind_check" CHECK ("calendar_sources"."kind" IN ('native', 'ics_upload', 'ics_subscription'))
);
--> statement-breakpoint
CREATE TABLE "focus_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"task_id" uuid,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"current_phase" text,
	"phase_started_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"planned_work_minutes" integer,
	"planned_break_minutes" integer,
	"actual_work_seconds" integer DEFAULT 0 NOT NULL,
	"actual_break_seconds" integer DEFAULT 0 NOT NULL,
	"scratchpad_md" text DEFAULT '' NOT NULL,
	"stopping_point_note" text,
	"next_action_note" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "focus_sessions_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "focus_sessions_mode_check" CHECK ("focus_sessions"."mode" IN ('pomodoro', 'flowtime', 'custom')),
	CONSTRAINT "focus_sessions_status_check" CHECK ("focus_sessions"."status" IN ('running', 'paused', 'completed', 'abandoned')),
	CONSTRAINT "focus_sessions_current_phase_check" CHECK ("focus_sessions"."current_phase" IN ('work', 'break')),
	CONSTRAINT "focus_sessions_paused_at_check" CHECK (("focus_sessions"."status" = 'paused') = ("focus_sessions"."paused_at" IS NOT NULL)),
	CONSTRAINT "focus_sessions_active_phase_check" CHECK ("focus_sessions"."status" NOT IN ('running', 'paused') OR ("focus_sessions"."current_phase" IS NOT NULL AND "focus_sessions"."phase_started_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"entry_number" integer NOT NULL,
	"entry_date" date NOT NULL,
	"entry_type" text DEFAULT 'freeform' NOT NULL,
	"mood_level" smallint,
	"task_id" uuid,
	"focus_session_id" uuid,
	"body_md" text DEFAULT '' NOT NULL,
	"content_version" integer DEFAULT 1 NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_entries_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "journal_entries_user_id_entry_number_unique" UNIQUE("user_id","entry_number"),
	CONSTRAINT "journal_entries_entry_type_check" CHECK ("journal_entries"."entry_type" IN ('freeform', 'daily_checkin', 'pre_exam_dump', 'session_reflection')),
	CONSTRAINT "journal_entries_mood_level_check" CHECK ("journal_entries"."mood_level" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"excerpt" text DEFAULT '' NOT NULL,
	"body_md" text DEFAULT '' NOT NULL,
	"content_version" integer DEFAULT 1 NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"last_edited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notes_user_id_id_unique" UNIQUE("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"color_token" text NOT NULL,
	CONSTRAINT "tags_user_id_id_unique" UNIQUE("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "task_subtasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"task_id" uuid NOT NULL,
	"title" text NOT NULL,
	"is_completed" boolean DEFAULT false NOT NULL,
	"position" text NOT NULL,
	CONSTRAINT "task_subtasks_position_check" CHECK (length("task_subtasks"."position") > 0 AND right("task_subtasks"."position", 1) <> '0')
);
--> statement-breakpoint
CREATE TABLE "task_tags" (
	"user_id" text NOT NULL,
	"task_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "task_tags_pk" PRIMARY KEY("user_id","task_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"source_event_id" uuid,
	"title" text NOT NULL,
	"description_md" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'todo' NOT NULL,
	"priority" text DEFAULT 'none' NOT NULL,
	"position" text NOT NULL,
	"due_date" date,
	"due_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "tasks_status_check" CHECK ("tasks"."status" IN ('todo', 'in_progress', 'done')),
	CONSTRAINT "tasks_priority_check" CHECK ("tasks"."priority" IN ('none', 'low', 'medium', 'high')),
	CONSTRAINT "tasks_position_check" CHECK (length("tasks"."position") > 0 AND right("tasks"."position", 1) <> '0'),
	CONSTRAINT "tasks_single_due_check" CHECK (num_nonnulls("tasks"."due_date", "tasks"."due_at") <= 1)
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allowed_emails" ADD CONSTRAINT "allowed_emails_invited_by_user_id_user_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_calendar_source_fk" FOREIGN KEY ("user_id","calendar_source_id") REFERENCES "public"."calendar_sources"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_master_event_fk" FOREIGN KEY ("user_id","master_event_id") REFERENCES "public"."calendar_events"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_sources" ADD CONSTRAINT "calendar_sources_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_task_fk" FOREIGN KEY ("user_id","task_id") REFERENCES "public"."tasks"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_task_fk" FOREIGN KEY ("user_id","task_id") REFERENCES "public"."tasks"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_focus_session_fk" FOREIGN KEY ("user_id","focus_session_id") REFERENCES "public"."focus_sessions"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_subtasks" ADD CONSTRAINT "task_subtasks_task_fk" FOREIGN KEY ("user_id","task_id") REFERENCES "public"."tasks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_tags" ADD CONSTRAINT "task_tags_task_fk" FOREIGN KEY ("user_id","task_id") REFERENCES "public"."tasks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_tags" ADD CONSTRAINT "task_tags_tag_fk" FOREIGN KEY ("user_id","tag_id") REFERENCES "public"."tags"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_source_event_fk" FOREIGN KEY ("user_id","source_event_id") REFERENCES "public"."calendar_events"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_events_ics_identity_unique" ON "calendar_events" USING btree ("user_id","calendar_source_id","ics_uid","recurrence_id") WHERE "calendar_events"."ics_uid" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "calendar_events_calendar_source_idx" ON "calendar_events" USING btree ("user_id","calendar_source_id");--> statement-breakpoint
CREATE INDEX "calendar_events_master_event_idx" ON "calendar_events" USING btree ("user_id","master_event_id") WHERE "calendar_events"."master_event_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "focus_sessions_task_idx" ON "focus_sessions" USING btree ("user_id","task_id") WHERE "focus_sessions"."task_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "focus_sessions_one_active_per_user_unique" ON "focus_sessions" USING btree ("user_id") WHERE "focus_sessions"."status" IN ('running', 'paused');--> statement-breakpoint
CREATE INDEX "journal_entries_task_idx" ON "journal_entries" USING btree ("user_id","task_id") WHERE "journal_entries"."task_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "journal_entries_focus_session_idx" ON "journal_entries" USING btree ("user_id","focus_session_id") WHERE "journal_entries"."focus_session_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "tags_user_id_lower_name_unique" ON "tags" USING btree ("user_id",lower("name"));--> statement-breakpoint
CREATE INDEX "task_subtasks_task_idx" ON "task_subtasks" USING btree ("user_id","task_id");--> statement-breakpoint
CREATE INDEX "task_tags_tag_idx" ON "task_tags" USING btree ("user_id","tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_source_event_unique" ON "tasks" USING btree ("user_id","source_event_id") WHERE "tasks"."source_event_id" IS NOT NULL;