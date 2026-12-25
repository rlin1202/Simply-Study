import { z } from "zod";

import type { NoteDraft } from "@/db/queries/notes";
import { editorText, MAX_BODY_LENGTH } from "@/lib/text/schema";

export const MAX_TITLE_LENGTH = 200;

/** Checks what the browser sends, and what the browser reads back from its own backup. */
export const noteDraftSchema: z.ZodType<NoteDraft> = z.object({
  title: editorText(MAX_TITLE_LENGTH),
  bodyMd: editorText(MAX_BODY_LENGTH),
});

export const noteIdSchema = z.uuid();
