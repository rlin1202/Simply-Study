import { z } from "zod";

import { plainText } from "@/lib/rich-text/markdown";

import { LIMITS } from "./limits";

/** Checks for everything the browser sends, as in lib/tasks/input.ts. */

// Postgres text cannot hold the NUL character, so it would fail the query.
const storable = z.string().refine((text) => !text.includes("\0"), "Remove the invalid character");

export const idSchema = z.uuid();

/** The name of a deck or a quiz, on one line. "é" can be one character or two, and is stored as one. */
export const nameSchema = (max: number) =>
  storable
    .trim()
    .min(1, "Enter a name")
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
