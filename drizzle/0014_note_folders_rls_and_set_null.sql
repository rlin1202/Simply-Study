-- Same lockdown as every other table: RLS on, zero policies. Drizzle's schema does not show it.
ALTER TABLE "public"."note_folders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Deleting a folder clears only the link, as in 0001. Drizzle can't express the column list, so the
-- TypeScript schema says "restrict" and this file is the truth.
ALTER TABLE "public"."notes" DROP CONSTRAINT "notes_folder_fk";
--> statement-breakpoint
ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_folder_fk" FOREIGN KEY ("user_id","folder_id") REFERENCES "public"."note_folders"("user_id","id") ON DELETE SET NULL ("folder_id");
