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

/** Index 0 is mood 1. */
export const MOOD_LABELS = ["Very low", "Low", "Okay", "Good", "Great"] as const;
export const moodText = (level: number | null) =>
  level === null ? "Not set" : MOOD_LABELS[level - 1];

const draftWith = (bodyMd: z.ZodType<string>): z.ZodType<JournalDraft> =>
  z.object({
    bodyMd,
    entryType: z.enum(ENTRY_TYPES),
    moodLevel: z.int().min(1).max(MOOD_LABELS.length).nullable(),
    taskId: z.uuid().nullish(),
  });

/** Checks what the browser sends. */
export const journalDraftSchema = draftWith(editorText(MAX_BODY_LENGTH));

/** Checks a backup in the browser. Like for notes, the text can be too long to save. */
export const journalBackupSchema = draftWith(z.string());

export const journalEntryIdSchema = z.uuid();
