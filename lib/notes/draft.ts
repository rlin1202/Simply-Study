import { z } from "zod";

import type { NoteDraft } from "@/db/queries/notes";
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
