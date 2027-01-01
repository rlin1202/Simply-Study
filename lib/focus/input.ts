import { z } from "zod";

import {
  isValidMinutes,
  MAX_NOTE_LENGTH,
  MAX_SCRATCHPAD_LENGTH,
  MINUTE_RANGES,
} from "./limits";

/**
 * Checks for everything the browser sends. TypeScript types are gone at run time, and anyone can
 * call a Server Action with any value, so these schemas are what the server relies on.
 */

const minutes = (phase: keyof typeof MINUTE_RANGES) =>
  z.number().refine((value) => isValidMinutes(value, phase));

// Postgres text cannot hold the NUL character. Dropping it is better than losing the whole text.
const text = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replaceAll("\0", ""));

/** Blank becomes null, so "wrote nothing" is stored in one way only. */
const note = text(MAX_NOTE_LENGTH).transform((value) => value.trim() || null);

export const idSchema = z.uuid();

export const phaseStartSchema = z.date();

export const taskLinkSchema = idSchema.nullable();

export const scratchpadSchema = text(MAX_SCRATCHPAD_LENGTH);

export const planSchema = z.object({
  taskId: taskLinkSchema,
  plannedWorkMinutes: minutes("work"),
  plannedBreakMinutes: minutes("break"),
  plannedLongBreakMinutes: minutes("longBreak").nullable(),
});

export const lengthsSchema = planSchema.omit({ taskId: true });

export const endSessionSchema = z.object({
  stoppingPoint: note,
  nextAction: note,
  scratchpad: scratchpadSchema,
});

/** What the dialog sends: plain text, before blank notes become null. */
export type EndSessionInput = z.input<typeof endSessionSchema>;
