import { z } from "zod";

import type { JournalDraft, JournalEntryType } from "@/db/queries/journal";
import { editorText, MAX_BODY_LENGTH } from "@/lib/text/schema";

// Record makes the compiler complain if the database gets a type that has no label here.
export const ENTRY_TYPE_LABELS: Record<JournalEntryType, string> = {
  freeform: "Freeform",
  daily_checkin: "Daily check-in",
  pre_exam_dump: "Pre-exam brain dump",
  session_reflection: "Session reflection",
};
export const ENTRY_TYPES = Object.keys(ENTRY_TYPE_LABELS) as JournalEntryType[];

/** Index 0 is mood 1. The words mean that nobody has to guess which end is good. */
export const MOOD_LABELS = ["1 · Very low", "2 · Low", "3 · Okay", "4 · Good", "5 · Great"] as const;

/** Checks what the browser sends, and what the browser reads back from its own backup. */
export const journalDraftSchema: z.ZodType<JournalDraft> = z.object({
  bodyMd: editorText(MAX_BODY_LENGTH),
  entryType: z.enum(ENTRY_TYPES),
  moodLevel: z.int().min(1).max(MOOD_LABELS.length).nullable(),
});

export const journalEntryIdSchema = z.uuid();
