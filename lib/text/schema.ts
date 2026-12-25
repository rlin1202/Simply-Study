import { z } from "zod";

/**
 * Text from an editor. Postgres cannot store the NUL character. Pasted text can contain it, and
 * nobody can see it, so it is dropped instead of refused.
 */
export const editorText = (max: number) =>
  z
    .string()
    .max(max)
    .transform((text) => text.replaceAll("\0", ""));

/** Far more than anyone types, and small enough to send with every autosave. */
export const MAX_BODY_LENGTH = 200_000;
