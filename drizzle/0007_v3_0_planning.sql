CREATE TABLE "reminder_emails" (
	"user_id" text NOT NULL,
	"local_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminder_emails_pk" PRIMARY KEY("user_id","local_date")
);
--> statement-breakpoint
CREATE TABLE "task_do_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"task_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_do_blocks_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "task_do_blocks_length_check" CHECK ("task_do_blocks"."ends_at" > "task_do_blocks"."starts_at" AND "task_do_blocks"."ends_at" - "task_do_blocks"."starts_at" <= interval '24 hours')
);
--> statement-breakpoint
DROP INDEX "calendar_events_master_event_idx";--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "morning_email" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "unsubscribe_token" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "reminder_emails" ADD CONSTRAINT "reminder_emails_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_do_blocks" ADD CONSTRAINT "task_do_blocks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_do_blocks" ADD CONSTRAINT "task_do_blocks_task_fk" FOREIGN KEY ("user_id","task_id") REFERENCES "public"."tasks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reminder_emails_created_at_idx" ON "reminder_emails" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "task_do_blocks_starts_at_idx" ON "task_do_blocks" USING btree ("user_id","starts_at");--> statement-breakpoint
CREATE INDEX "task_do_blocks_task_idx" ON "task_do_blocks" USING btree ("user_id","task_id");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_events_changed_date_unique" ON "calendar_events" USING btree ("user_id","master_event_id","recurrence_id") WHERE "calendar_events"."master_event_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_unsubscribe_token_unique" UNIQUE("unsubscribe_token");--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_changed_date_check" CHECK ("calendar_events"."master_event_id" IS NULL OR "calendar_events"."recurrence_id" <> '');