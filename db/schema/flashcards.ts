import { sql, type AnyColumn } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { instant, isOneOf, timestamps } from "./helpers";

export const flashcardDecks = pgTable(
  "flashcard_decks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("flashcard_decks_user_id_id_unique").on(t.userId, t.id),
    uniqueIndex("flashcard_decks_user_id_lower_name_unique").on(t.userId, sql`lower(${t.name})`),
  ],
);

export const flashcards = pgTable(
  "flashcards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    deckId: uuid("deck_id").notNull(),
    frontMd: text("front_md").notNull(),
    backMd: text("back_md").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("flashcards_user_id_id_unique").on(t.userId, t.id),
    foreignKey({
      name: "flashcards_deck_fk",
      columns: [t.userId, t.deckId],
      foreignColumns: [flashcardDecks.userId, flashcardDecks.id],
    }).onDelete("cascade"),
    // The cards of a deck in the order they are listed. `id` settles two from the same moment.
    index("flashcards_deck_idx").on(t.userId, t.deckId, t.createdAt, t.id),
  ],
);

export const quizzes = pgTable(
  "quizzes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The deck it was made from. Null for one written by hand, or whose deck is gone. */
    deckId: uuid("deck_id"),
    title: text("title").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("quizzes_user_id_id_unique").on(t.userId, t.id),
    // The companion SQL migration replaces this with ON DELETE SET NULL (deck_id).
    foreignKey({
      name: "quizzes_deck_fk",
      columns: [t.userId, t.deckId],
      foreignColumns: [flashcardDecks.userId, flashcardDecks.id],
    }).onDelete("restrict"),
    index("quizzes_deck_idx")
      .on(t.userId, t.deckId)
      .where(sql`${t.deckId} IS NOT NULL`),
  ],
);

/**
 * `choice` is answered by choosing options, and the server grades it. For `self_check` the student
 * thinks of the answer, sees the right one and says whether they knew it. That answer is its only
 * option.
 */
export const QUESTION_KINDS = ["choice", "self_check"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];
export type QuestionOption = { textMd: string; isCorrect: boolean };

// The server checks what is in the list. This only keeps out what no code could read.
const isList = (column: AnyColumn) => sql`jsonb_typeof(${column}) = 'array'`;

export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    quizId: uuid("quiz_id").notNull(),
    /** The card it was made from, so that a missed question can become a card to review. */
    flashcardId: uuid("flashcard_id"),
    kind: text("kind", { enum: QUESTION_KINDS }).notNull(),
    questionMd: text("question_md").notNull(),
    options: jsonb("options").$type<QuestionOption[]>().notNull(),
    // A Base-62 key as in `tasks`. Sort with `COLLATE "C"`, then `id`.
    position: text("position").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("quiz_questions_user_id_id_unique").on(t.userId, t.id),
    foreignKey({
      name: "quiz_questions_quiz_fk",
      columns: [t.userId, t.quizId],
      foreignColumns: [quizzes.userId, quizzes.id],
    }).onDelete("cascade"),
    // The companion SQL migration replaces this with ON DELETE SET NULL (flashcard_id).
    foreignKey({
      name: "quiz_questions_flashcard_fk",
      columns: [t.userId, t.flashcardId],
      foreignColumns: [flashcards.userId, flashcards.id],
    }).onDelete("restrict"),
    index("quiz_questions_quiz_idx").on(t.userId, t.quizId),
    index("quiz_questions_flashcard_idx")
      .on(t.userId, t.flashcardId)
      .where(sql`${t.flashcardId} IS NOT NULL`),
    check("quiz_questions_kind_check", isOneOf(t.kind, QUESTION_KINDS)),
    check("quiz_questions_options_check", isList(t.options)),
    check(
      "quiz_questions_position_check",
      sql`length(${t.position}) > 0 AND right(${t.position}, 1) <> '0'`,
    ),
  ],
);

export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    quizId: uuid("quiz_id").notNull(),
    startedAt: instant("started_at").notNull().defaultNow(),
    /** Null while it is open. The score is counted once, when it ends. */
    finishedAt: instant("finished_at"),
    questionCount: smallint("question_count").notNull(),
    correctCount: smallint("correct_count"),
  },
  (t) => [
    unique("quiz_attempts_user_id_id_unique").on(t.userId, t.id),
    foreignKey({
      name: "quiz_attempts_quiz_fk",
      columns: [t.userId, t.quizId],
      foreignColumns: [quizzes.userId, quizzes.id],
    }).onDelete("cascade"),
    // Two tabs go on with the same one.
    uniqueIndex("quiz_attempts_one_open_per_quiz_unique")
      .on(t.userId, t.quizId)
      .where(sql`${t.finishedAt} IS NULL`),
    index("quiz_attempts_quiz_idx").on(t.userId, t.quizId, t.startedAt),
    check(
      "quiz_attempts_finished_check",
      sql`(${t.finishedAt} IS NULL) = (${t.correctCount} IS NULL)`,
    ),
    check("quiz_attempts_score_check", sql`${t.correctCount} BETWEEN 0 AND ${t.questionCount}`),
  ],
);

/** One row per question, created with the attempt. The copy keeps old results as they were. */
export const quizAttemptResponses = pgTable(
  "quiz_attempt_responses",
  {
    userId: text("user_id").notNull(),
    attemptId: uuid("attempt_id").notNull(),
    /** From 0. The order in this attempt. */
    position: smallint("position").notNull(),
    questionId: uuid("question_id"),
    kind: text("kind", { enum: QUESTION_KINDS }).notNull(),
    questionMd: text("question_md").notNull(),
    options: jsonb("options").$type<QuestionOption[]>().notNull(),
    /** Places in `options`, from 0. Empty for `self_check`. Null until it is answered. */
    chosen: smallint("chosen").array(),
    isCorrect: boolean("is_correct"),
    answeredAt: instant("answered_at"),
  },
  (t) => [
    primaryKey({
      name: "quiz_attempt_responses_pk",
      columns: [t.userId, t.attemptId, t.position],
    }),
    foreignKey({
      name: "quiz_attempt_responses_attempt_fk",
      columns: [t.userId, t.attemptId],
      foreignColumns: [quizAttempts.userId, quizAttempts.id],
    }).onDelete("cascade"),
    // The companion SQL migration replaces this with ON DELETE SET NULL (question_id).
    foreignKey({
      name: "quiz_attempt_responses_question_fk",
      columns: [t.userId, t.questionId],
      foreignColumns: [quizQuestions.userId, quizQuestions.id],
    }).onDelete("restrict"),
    index("quiz_attempt_responses_question_idx")
      .on(t.userId, t.questionId)
      .where(sql`${t.questionId} IS NOT NULL`),
    check("quiz_attempt_responses_kind_check", isOneOf(t.kind, QUESTION_KINDS)),
    check("quiz_attempt_responses_options_check", isList(t.options)),
    // All three are set by the one answer.
    check(
      "quiz_attempt_responses_answered_check",
      sql`num_nonnulls(${t.chosen}, ${t.isCorrect}, ${t.answeredAt}) IN (0, 3)`,
    ),
  ],
);
