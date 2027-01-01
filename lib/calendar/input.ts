import { z } from "zod";

import {
  MAX_CALENDAR_NAME_LENGTH,
  MAX_EVENTS,
  MAX_FILE_BYTES,
  MAX_UID_LENGTH,
} from "@/lib/ics/limits";
import { CALENDAR_COLORS } from "@/lib/tasks/tag-colors";

/** A day such as "2026-01-15". The limits match the years that an imported file may use. */
export const daySchema = z.iso
  .date()
  .refine((day) => day >= "1900-01-01" && day <= "2199-12-31");

export const eventIdSchema = z.uuid();
/** Which date of a series is meant: a day, or a moment in UTC. It has to be one of its dates too. */
export const occurrenceSchema = z.union([daySchema, z.iso.datetime()]);
export const calendarIdSchema = z.uuid();
export const visibleSchema = z.boolean();

export const FILE_TOO_LARGE = "This file is larger than 2 MB. Export a shorter time span and try again.";

const calendarName = z
  .string()
  .trim()
  .max(MAX_CALENDAR_NAME_LENGTH, `Keep the name to ${MAX_CALENDAR_NAME_LENGTH} characters`)
  // Postgres text cannot hold the NUL character, so it would fail the query.
  .refine((name) => !name.includes("\0"), "Remove the invalid character from the name");

export const editCalendarSchema = z.object({
  name: calendarName.min(1, "Enter a name"),
  colorToken: z.enum(CALENDAR_COLORS, "Choose a color"),
});

const uploadFields = {
  file: z
    .instanceof(File, { error: "Choose an .ics file" })
    .refine((file) => file.size > 0, "Choose an .ics file")
    .refine((file) => file.size <= MAX_FILE_BYTES, FILE_TOO_LARGE),
  /** The calendar to update. Null makes a new one. */
  calendarId: z.uuid("Choose where the events should go").nullable(),
};

/** Ids of checklist rows, as JSON because a form can only hold text. */
const uidList = z
  .string()
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue("The selection can't be read. Start the import again.");
      return z.NEVER;
    }
  })
  // A row is for an event in the file or for one that is gone from it, so twice as many.
  .pipe(z.array(z.string().max(MAX_UID_LENGTH)).max(2 * MAX_EVENTS))
  .transform((uids) => new Set(uids));

export const previewSchema = z.object(uploadFields);

export const importSchema = z.object({
  ...uploadFields,
  // The id for a new calendar, the same for every try. A tab from before this was added has none.
  newId: z.uuid().optional(),
  // Ignored when a calendar is updated, which keeps its name.
  name: calendarName,
  update: uidList,
  restore: uidList,
});
