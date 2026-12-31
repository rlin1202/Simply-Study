/** A time of day on the 12-hour clock, as the columns of the time picker show it. */
export interface TimeParts {
  /** 1 to 12. */
  hour: number;
  minute: number;
  period: "AM" | "PM";
}

/**
 * What was typed: a time as "HH:MM" on the 24-hour clock, or why there is none. The error is null
 * for an empty text. `morning` is the time that is meant if only AM or PM is missing and it is AM.
 */
export type TypedTime = { time: string } | { error: string | null; morning?: string };

const two = (part: number) => String(part).padStart(2, "0");

/** 9, 930, 9:30, 9.30, 21:30, 14h, 14h30 or 14:30 Uhr, then maybe a, am or a.m. */
const TIME = /^(\d{1,2})(?:[:. h]?(\d{2})|\s?h)?\s*(?:uhr|([ap])(?:\.?m\.?)?)?$/;

/** Turns the wide characters of a Japanese or Chinese keyboard and Arabic and Persian digits into plain ones. */
const toPlain = (text: string) =>
  text.normalize("NFKC").replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf));

/**
 * Reads a typed time in one pass, O(n) in the length of the text.
 *
 * An hour from 1 to 12 without AM or PM is refused instead of guessed: a deadline that is
 * 12 hours off is worse than one more tap. 0 and 13 to 23 only exist on the 24-hour clock.
 */
export function readTime(text: string): TypedTime {
  const typed = toPlain(text).trim().toLowerCase();
  if (typed === "") return { error: null };

  const match = TIME.exec(typed);
  const hour = Number(match?.[1]);
  const minute = Number(match?.[2] ?? 0);
  const period = match?.[3];
  const isOnClock = match !== null && minute < 60 && (period ? hour >= 1 && hour <= 12 : hour < 24);
  if (!isOnClock) return { error: "Enter a time such as 9:30 AM or 21:30." };

  if (!period && hour >= 1 && hour <= 12) {
    const shown = `${hour}:${two(minute)}`;
    return {
      error: `Add AM or PM: ${shown} AM or ${shown} PM.`,
      morning: `${two(hour % 12)}:${two(minute)}`,
    };
  }
  // 12 AM is hour 0 and 12 PM is hour 12.
  const hour24 = period ? (hour % 12) + (period === "p" ? 12 : 0) : hour;
  return { time: `${two(hour24)}:${two(minute)}` };
}

export function toParts(time: string): TimeParts {
  const [hour, minute] = time.split(":").map(Number);
  return { hour: hour % 12 || 12, minute, period: hour < 12 ? "AM" : "PM" };
}

/** "9:30 AM", the way every other screen shows a time. */
export const partsToText = ({ hour, minute, period }: TimeParts): string =>
  `${hour}:${two(minute)} ${period}`;
