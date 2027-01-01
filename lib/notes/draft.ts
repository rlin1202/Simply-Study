import { z } from "zod";

import type { NoteDraft, NotePlace } from "@/db/queries/notes";
import { editorText, MAX_BODY_LENGTH } from "@/lib/text/schema";

export const MAX_TITLE_LENGTH = 200;

/** Checks what the browser sends. */
export const noteDraftSchema: z.ZodType<NoteDraft> = z.object({
  title: editorText(MAX_TITLE_LENGTH),
  bodyMd: editorText(MAX_BODY_LENGTH),
});

/**
 * Checks a backup in the browser. It has no length limits: a text that is too long to save must
 * still come back after a reload, so the student can shorten it.
 */
export const noteBackupSchema: z.ZodType<NoteDraft> = z.object({
  title: z.string(),
  bodyMd: z.string(),
});

export const noteIdSchema = z.uuid();

export const MAX_FOLDER_NAME = 40;

export const folderIdSchema = z.uuid();

/** As in tags, the name is stored in one form, because "é" can be one character or two. */
export const folderNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name")
  .max(MAX_FOLDER_NAME, `Keep it to ${MAX_FOLDER_NAME} characters`)
  .refine((name) => !name.includes("\0"), "Remove the invalid character")
  .overwrite((name) => name.normalize("NFC"));

/** What to change about where a note is kept. What is left out stays as it is. */
export const notePlaceSchema: z.ZodType<Partial<NotePlace>> = z
  .object({ folderId: folderIdSchema.nullable(), isPinned: z.boolean(), isArchived: z.boolean() })
  .partial();
