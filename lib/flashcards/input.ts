import { z } from "zod";

import { QUESTION_KINDS } from "@/db/schema";
import { plainText } from "@/lib/rich-text/markdown";

import { LIMITS } from "./limits";

/** Checks for everything the browser sends, as in lib/tasks/input.ts. */

// Postgres text cannot hold the NUL character, so it would fail the query.
const storable = z.string().refine((text) => !text.includes("\0"), "Remove the invalid character");

export const idSchema = z.uuid();

/** The name of a deck or a quiz, on one line. "é" can be one character or two, and is stored as one. */
export const nameSchema = (max: number, missing = "Enter a name") =>
  storable
    .trim()
    .min(1, missing)
    .max(max, `Keep it to ${max} characters`)
    .overwrite((name) => name.normalize("NFC"));

/** A formatted text. One with only formatting, such as an empty list, counts as missing. */
export const richTextSchema = (missing: string) =>
  storable
    .max(LIMITS.side, `Keep it to ${LIMITS.side.toLocaleString("en-US")} characters, formatting included`)
    .refine((text) => plainText(text).trim() !== "", missing);

export const deckNameSchema = nameSchema(LIMITS.deckName);

export const cardInputSchema = z.object({
  frontMd: richTextSchema("Write something on the front"),
  backMd: richTextSchema("Write something on the back"),
});
export type CardInput = z.infer<typeof cardInputSchema>;

export const quizTitleSchema = nameSchema(LIMITS.quizTitle, "Enter a title");

/** A deck to make questions from, or none for a quiz that is written by hand. */
export const newQuizSchema = z.object({
  title: quizTitleSchema,
  deckId: idSchema.nullable(),
  count: z.int().min(1).max(LIMITS.questionsPerQuiz),
});

/** The message for a question comes with the field it belongs to: "questionMd", "options" or "options.2". */
export const questionInputSchema = z
  .object({
    kind: z.enum(QUESTION_KINDS),
    questionMd: richTextSchema("Write a question"),
    options: z
      .array(z.object({ textMd: richTextSchema("Write something here"), isCorrect: z.boolean() }))
      .min(1)
      .max(LIMITS.maxOptions, `A question can have ${LIMITS.maxOptions} options`),
  })
  .superRefine(({ kind, options }, context) => {
    const refuse = (message: string, ...path: number[]) =>
      context.addIssue({ code: "custom", message, path: ["options", ...path] });
    if (kind === "self_check") {
      if (options.length !== 1 || !options[0].isCorrect) refuse("Write one answer");
      return;
    }
    if (options.length < LIMITS.minOptions) refuse(`Add at least ${LIMITS.minOptions} options`);
    else if (!options.some(({ isCorrect }) => isCorrect)) refuse("Tick at least one option as correct");
    const seen = new Set<string>();
    options.forEach(({ textMd }, place) => {
      // Only what is the same letter by letter. "AA" and "Aa" can be two answers, which the student knows best.
      const key = textMd.normalize("NFC").replace(/\s+/g, " ").trim();
      if (seen.has(key)) refuse("This option is there already", place);
      seen.add(key);
    });
  });
export type QuestionInput = z.infer<typeof questionInputSchema>;
