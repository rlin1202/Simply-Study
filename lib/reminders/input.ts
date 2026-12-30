import { z } from "zod";

import { eventTexts } from "@/lib/calendar/event-input";

/** Checks what the reminder form sends. Anyone can call a Server Action with any value. */
export const reminderInputSchema = z.object({
  title: eventTexts.title,
  day: eventTexts.day,
  time: eventTexts.time,
  repeat: eventTexts.repeat,
  timeZone: eventTexts.timeZone,
  byEmail: z.boolean(),
});

export type ReminderInput = z.output<typeof reminderInputSchema>;
