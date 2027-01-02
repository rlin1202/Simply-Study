-- Same lockdown as every other table: RLS on, zero policies. Drizzle's schema does not show it.
ALTER TABLE "public"."flashcard_decks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."flashcards" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."quizzes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."quiz_questions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."quiz_attempts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."quiz_attempt_responses" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Deleting a deck, a card or a question clears only the link, as in 0001. Drizzle can't express the
-- column list, so the TypeScript schema says "restrict" and this file is the truth.
ALTER TABLE "public"."quizzes" DROP CONSTRAINT "quizzes_deck_fk";
--> statement-breakpoint
ALTER TABLE "public"."quizzes" ADD CONSTRAINT "quizzes_deck_fk" FOREIGN KEY ("user_id","deck_id") REFERENCES "public"."flashcard_decks"("user_id","id") ON DELETE SET NULL ("deck_id");
--> statement-breakpoint
ALTER TABLE "public"."quiz_questions" DROP CONSTRAINT "quiz_questions_flashcard_fk";
--> statement-breakpoint
ALTER TABLE "public"."quiz_questions" ADD CONSTRAINT "quiz_questions_flashcard_fk" FOREIGN KEY ("user_id","flashcard_id") REFERENCES "public"."flashcards"("user_id","id") ON DELETE SET NULL ("flashcard_id");
--> statement-breakpoint
ALTER TABLE "public"."quiz_attempt_responses" DROP CONSTRAINT "quiz_attempt_responses_question_fk";
--> statement-breakpoint
ALTER TABLE "public"."quiz_attempt_responses" ADD CONSTRAINT "quiz_attempt_responses_question_fk" FOREIGN KEY ("user_id","question_id") REFERENCES "public"."quiz_questions"("user_id","id") ON DELETE SET NULL ("question_id");
