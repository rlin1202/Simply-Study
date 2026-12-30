import { z } from "zod";

import { readTimezone } from "@/lib/auth/timezone";
import { isSafeAddress } from "@/lib/rich-text/address";
import { LIMITS } from "@/lib/tasks/limits";
import { MAX_URL_LENGTH } from "@/lib/ics/limits";

import { daySchema } from "./input";
import { NO_REPEAT, REPEAT_KINDS, WEEKDAY_CODES } from "./repeat";

/** Checks what the event form sends. Anyone can call a Server Action with any value. */

// Postgres text cannot hold the NUL character, so it would fail the query.
const plainText = z.string().refine((text) => !text.includes("\0"), "Remove the invalid character");

const day = (message: string) => 
  z.string().refine((text) => daySchema.safeParse(text).success, message);
const time = (message: string) => z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, message);

const texts = {
  // The same lengths as for a task, so nothing is cut off when the event becomes one.
  title: plainText
    .trim()
    .min(1, "Enter a title")
    .max(LIMITS.title, `Keep it to ${LIMITS.title} characters`),
  description: plainText.max(
    LIMITS.description,
    `Keep the description to ${LIMITS.description.toLocaleString("en-US")} characters`,
  ),
  /** Empty for none. */
  url: plainText
    .trim()
    .max(MAX_URL_LENGTH, "This link is too long")
    .refine((url) => url === "" || (isSafeAddress(url) && /^https?:/i.test(url)), {
      message: "Enter a web address such as https://example.com",
    }),
  /** Left out by the form for a single date of a series, which can't repeat itself. */
  repeat: z
    .object({
      kind: z.enum(REPEAT_KINDS),
      days: z.array(z.enum(WEEKDAY_CODES)).max(WEEKDAY_CODES.length),
      until: z.union([z.literal(""), daySchema]),
    })
    .default(NO_REPEAT),
  /** The zone in which the form showed the times. The profile can have changed since. */
  timeZone: z.string().refine((name) => readTimezone(name) !== null, "Reload the page and try again"),
};

export const eventInputSchema = z.discriminatedUnion("isAllDay", [
  z.object({
    ...texts,
    isAllDay: z.literal(true),
    startDay: day("Choose a day"),
    startTime: z.string().transform(() => ""),
    endDay: day("Choose a day"),
    endTime: z.string().transform(() => ""),
  }),
  z.object({
    ...texts,
    isAllDay: z.literal(false),
    startDay: day("Choose a day"),
    startTime: time("Enter a time"),
    endDay: day("Choose a day"),
    endTime: time("Enter a time"),
  }),
]);

export type EventInput = z.output<typeof eventInputSchema>;

/** The parts that a reminder has too. */
export const eventTexts = {
  title: texts.title,
  repeat: texts.repeat,
  timeZone: texts.timeZone,
  day: day("Choose a day"),
};

/** Empty for none. */
export const optionalTime = z
  .string()
  .regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d)?$/, "Enter a time, or leave it empty");
