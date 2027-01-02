CREATE TABLE "flashcard_decks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flashcard_decks_user_id_id_unique" UNIQUE("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "flashcards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"deck_id" uuid NOT NULL,
	"front_md" text NOT NULL,
	"back_md" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flashcards_user_id_id_unique" UNIQUE("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "quiz_attempt_responses" (
	"user_id" text NOT NULL,
	"attempt_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"question_id" uuid,
	"kind" text NOT NULL,
	"question_md" text NOT NULL,
	"options" jsonb NOT NULL,
	"chosen" smallint[],
	"is_correct" boolean,
	"answered_at" timestamp with time zone,
	CONSTRAINT "quiz_attempt_responses_pk" PRIMARY KEY("user_id","attempt_id","position"),
	CONSTRAINT "quiz_attempt_responses_kind_check" CHECK ("quiz_attempt_responses"."kind" IN ('choice', 'self_check')),
	CONSTRAINT "quiz_attempt_responses_options_check" CHECK (jsonb_typeof("quiz_attempt_responses"."options") = 'array'),
	CONSTRAINT "quiz_attempt_responses_answered_check" CHECK (num_nonnulls("quiz_attempt_responses"."chosen", "quiz_attempt_responses"."is_correct", "quiz_attempt_responses"."answered_at") IN (0, 3))
);
--> statement-breakpoint
CREATE TABLE "quiz_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"quiz_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"question_count" smallint NOT NULL,
	"correct_count" smallint,
	CONSTRAINT "quiz_attempts_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "quiz_attempts_finished_check" CHECK (("quiz_attempts"."finished_at" IS NULL) = ("quiz_attempts"."correct_count" IS NULL)),
	CONSTRAINT "quiz_attempts_score_check" CHECK ("quiz_attempts"."correct_count" BETWEEN 0 AND "quiz_attempts"."question_count")
);
--> statement-breakpoint
CREATE TABLE "quiz_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"quiz_id" uuid NOT NULL,
	"flashcard_id" uuid,
	"kind" text NOT NULL,
	"question_md" text NOT NULL,
	"options" jsonb NOT NULL,
	"position" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiz_questions_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "quiz_questions_kind_check" CHECK ("quiz_questions"."kind" IN ('choice', 'self_check')),
	CONSTRAINT "quiz_questions_options_check" CHECK (jsonb_typeof("quiz_questions"."options") = 'array'),
	CONSTRAINT "quiz_questions_position_check" CHECK (length("quiz_questions"."position") > 0 AND right("quiz_questions"."position", 1) <> '0')
);
--> statement-breakpoint
CREATE TABLE "quizzes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"deck_id" uuid,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quizzes_user_id_id_unique" UNIQUE("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "flashcard_decks" ADD CONSTRAINT "flashcard_decks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_deck_fk" FOREIGN KEY ("user_id","deck_id") REFERENCES "public"."flashcard_decks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempt_responses" ADD CONSTRAINT "quiz_attempt_responses_attempt_fk" FOREIGN KEY ("user_id","attempt_id") REFERENCES "public"."quiz_attempts"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempt_responses" ADD CONSTRAINT "quiz_attempt_responses_question_fk" FOREIGN KEY ("user_id","question_id") REFERENCES "public"."quiz_questions"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_quiz_fk" FOREIGN KEY ("user_id","quiz_id") REFERENCES "public"."quizzes"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_quiz_fk" FOREIGN KEY ("user_id","quiz_id") REFERENCES "public"."quizzes"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_flashcard_fk" FOREIGN KEY ("user_id","flashcard_id") REFERENCES "public"."flashcards"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_deck_fk" FOREIGN KEY ("user_id","deck_id") REFERENCES "public"."flashcard_decks"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "flashcard_decks_user_id_lower_name_unique" ON "flashcard_decks" USING btree ("user_id",lower("name"));--> statement-breakpoint
CREATE INDEX "flashcards_deck_idx" ON "flashcards" USING btree ("user_id","deck_id","created_at","id");--> statement-breakpoint
CREATE INDEX "quiz_attempt_responses_question_idx" ON "quiz_attempt_responses" USING btree ("user_id","question_id") WHERE "quiz_attempt_responses"."question_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "quiz_attempts_one_open_per_quiz_unique" ON "quiz_attempts" USING btree ("user_id","quiz_id") WHERE "quiz_attempts"."finished_at" IS NULL;--> statement-breakpoint
CREATE INDEX "quiz_attempts_quiz_idx" ON "quiz_attempts" USING btree ("user_id","quiz_id","started_at");--> statement-breakpoint
CREATE INDEX "quiz_questions_quiz_idx" ON "quiz_questions" USING btree ("user_id","quiz_id");--> statement-breakpoint
CREATE INDEX "quiz_questions_flashcard_idx" ON "quiz_questions" USING btree ("user_id","flashcard_id") WHERE "quiz_questions"."flashcard_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "quizzes_deck_idx" ON "quizzes" USING btree ("user_id","deck_id") WHERE "quizzes"."deck_id" IS NOT NULL;