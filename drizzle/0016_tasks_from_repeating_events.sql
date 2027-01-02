DROP INDEX "tasks_source_event_unique";--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "source_occurrence_key" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- A task made from an event that repeats since then belongs to its first date.
UPDATE "tasks" SET "source_occurrence_key" = CASE
	WHEN "event"."is_all_day" THEN to_char("event"."start_date", 'YYYY-MM-DD')
	ELSE to_char("event"."starts_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
END
FROM "calendar_events" AS "event"
WHERE "event"."user_id" = "tasks"."user_id" AND "event"."id" = "tasks"."source_event_id"
	AND "event"."rrule" IS NOT NULL AND "tasks"."source_occurrence_key" = '';--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_source_event_unique" ON "tasks" USING btree ("user_id","source_event_id","source_occurrence_key") WHERE "tasks"."source_event_id" IS NOT NULL;