import { parseIcsFile } from "@/lib/ics/parse";
import type { IcsEvent, ParsedIcsFile } from "@/lib/ics/types";

export const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

export const vevent = (...lines: string[]): string =>
  ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");

export const vcalendar = (...lines: string[]): string =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...lines, "END:VCALENDAR", ""].join("\r\n");

export const parse = (text: string | Uint8Array) =>
  parseIcsFile(typeof text === "string" ? encode(text) : text, {
    defaultTimeZone: "America/New_York",
  });

/** Parses a file that must be accepted. */
export function parseOk(text: string | Uint8Array): ParsedIcsFile {
  const result = parse(text);
  if (!result.ok) throw new Error(`File was refused: ${result.error}`);
  return result;
}

/** Parses one VEVENT that must be accepted, with a UID and start unless the lines set them. */
export function parseEvent(...lines: string[]): IcsEvent {
  const has = (name: string) => lines.some((line) => line.startsWith(name));
  if (!has("UID")) lines.unshift("UID:event-1");
  if (!has("DTSTART")) lines.push("DTSTART:20250110T140000Z");
  const { events, issues } = parseOk(vcalendar(vevent(...lines)));
  if (events.length !== 1) throw new Error(`Event was skipped: ${JSON.stringify(issues)}`);
  return events[0];
}

/** Returns the issue code of one VEVENT that must be skipped. */
export function skipReason(...lines: string[]): string {
  const { events, issues } = parseOk(vcalendar(vevent("UID:event-1", ...lines)));
  if (events.length !== 0 || issues.length !== 1) throw new Error("Event was not skipped");
  return issues[0].code;
}
