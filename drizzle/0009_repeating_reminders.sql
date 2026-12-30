CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"timezone" text NOT NULL,
	"rrule" text,
	"rrule_until_at" timestamp with time zone,
	"done_until" timestamp with time zone DEFAULT now() NOT NULL,
	"by_email" boolean DEFAULT false NOT NULL,
	"next_email_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "reminders_email_check" CHECK ("reminders"."by_email" OR "reminders"."next_email_at" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "reminder_emails" ADD COLUMN "slot" text DEFAULT 'morning' NOT NULL;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reminders_next_email_at_idx" ON "reminders" USING btree ("next_email_at") WHERE "reminders"."next_email_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "reminder_emails" DROP CONSTRAINT "reminder_emails_pk";
--> statement-breakpoint
ALTER TABLE "reminder_emails" ADD CONSTRAINT "reminder_emails_pk" PRIMARY KEY("user_id","local_date","slot");