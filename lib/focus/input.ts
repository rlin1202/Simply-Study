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

export const lengthsSchema = z.object({
  plannedWorkMinutes: minutes("work"),
  plannedBreakMinutes: minutes("break"),
  plannedLongBreakMinutes: minutes("longBreak").nullable(),
});

/** A countdown has lengths. Flowtime has none, because it counts up. */
export const planSchema = z.union([
  lengthsSchema.extend({ taskId: taskLinkSchema }),
  z.object({ taskId: taskLinkSchema, isFlowtime: z.literal(true) }),
]);

export const endSessionSchema = z.object({
  stoppingPoint: note,
  nextAction: note,
  /** Null if nothing was typed here, so that the text from another tab stays. */
  scratchpad: scratchpadSchema.nullable(),
  /** When a flowtime session really stopped, if the student was away. */
  until: z.date().nullable().default(null),
  /** The phase that the dialog counted. Tabs from before an update don't send it. */
  seen: z
    .object({ isPaused: z.boolean(), phaseStartedAt: z.date() })
    .nullable()
    .default(null),
});

/** What the dialog sends: plain text, before blank notes become null. */
export type EndSessionInput = z.input<typeof endSessionSchema>;
