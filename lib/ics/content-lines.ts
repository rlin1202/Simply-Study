import { MAX_EVENTS, MAX_FILE_BYTES } from "./limits";
import { IcsFileError } from "./types";

/** One line such as `DTSTART;TZID=America/New_York:20250110T090000`. */
export type IcsProperty = {
  name: string;
  params: Map<string, string>;
  value: string;
};

export type IcsCalendar = {
  properties: IcsProperty[];
  /** The properties of each VEVENT, without those of nested components such as VALARM. */
  events: IcsProperty[][];
};

const TAB = 0x09;
const LF = 0x0a;
const CR = 0x0d;
const SPACE = 0x20;

/**
 * Joins folded lines: a line break followed by a space or tab continues the previous line.
 * This works on bytes, because folding counts bytes and may split a UTF-8 character in two.
 * Decoding first would turn both halves into replacement characters. O(n) time and space.
 */
function unfold(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let length = 0;
  let i = 0;
  while (i < bytes.length) {
    let next = i;
    if (bytes[next] === CR) next++;
    if (bytes[next] === LF) next++;
    if (next > i && (bytes[next] === SPACE || bytes[next] === TAB)) {
      i = next + 1;
    } else {
      out[length++] = bytes[i++];
    }
  }
  return out.subarray(0, length);
}

/**
 * Splits `NAME;PARAM=value;PARAM="quoted":value`. A `:` or `;` inside quotes is plain text.
 * Returns null if the line has no name or no value separator. O(length).
 */
export function parseProperty(line: string): IcsProperty | null {
  const head: string[] = [];
  let partStart = 0;
  let isQuoted = false;
  let i = 0;
  for (; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      isQuoted = !isQuoted;
    } else if (!isQuoted && (char === ";" || char === ":")) {
      head.push(line.slice(partStart, i));
      partStart = i + 1;
      if (char === ":") break;
    }
  }
  if (i === line.length || !head[0]) return null;

  const params = new Map<string, string>();
  for (const part of head.slice(1)) {
    const equals = part.indexOf("=");
    if (equals > 0) {
      params.set(part.slice(0, equals).toUpperCase(), part.slice(equals + 1).replaceAll('"', ""));
    }
  }
  return { name: head[0].toUpperCase(), params, value: line.slice(i + 1) };
}

/**
 * The text of a file. The standard asks for UTF-8, but older systems and some editors write UTF-16,
 * which starts with a mark, or Windows-1252, the old format of western Europe, which has none.
 *
 * A UTF-8 file with a few broken bytes must keep its good accents. In Windows-1252, an accent is
 * hardly ever valid UTF-8, so what there is more of decides. O(n).
 */
function readText(bytes: Uint8Array): { text: string; hasUncertainLetters: boolean } {
  const mark = (bytes[0] << 8) | bytes[1];
  const utf16 = mark === 0xfffe ? "utf-16le" : mark === 0xfeff ? "utf-16be" : null;
  const utf8 = utf16 ? new TextEncoder().encode(new TextDecoder(utf16).decode(bytes)) : bytes;

  const unfolded = unfold(utf8);
  // TextDecoder drops a leading byte order mark, and replaces invalid UTF-8 unless it is strict.
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(unfolded), hasUncertainLetters: false };
  } catch {
    const text = new TextDecoder("utf-8").decode(unfolded);
    let [broken, good] = [0, 0];
    for (const character of text) {
      if (character === "\uFFFD") broken++;
      else if (character > "\x7F") good++;
    }
    return {
      // In the older format a letter before a quotation mark can be good by chance.
      text: broken > 2 * good ? new TextDecoder("windows-1252").decode(unfolded) : text,
      hasUncertainLetters: true,
    };
  }
}

/**
 * Reads the calendars in a file and the events in each. Lines that are not properties are
 * ignored, because some exporters forget to fold long text. Broken nesting is not: it means
 * we can't tell which event a line belongs to. O(n) in the file size.
 */
export function readCalendars(bytes: Uint8Array): {
  calendars: IcsCalendar[];
  /** Whether some letters may be wrong. */
  hasUncertainLetters: boolean;
} {
  if (bytes.length > MAX_FILE_BYTES) throw new IcsFileError("too_large");

  const { text, hasUncertainLetters } = readText(bytes);
  const lines = text.split(/\r\n|\n|\r/);

  const calendars: IcsCalendar[] = [];
  // Names of the components we are inside. A list, not recursion, so deep nesting is harmless.
  const open: string[] = [];
  let eventCount = 0;

  for (const line of lines) {
    const property = parseProperty(line);
    if (!property) {
      if (calendars.length === 0 && line.trim() !== "") throw new IcsFileError("not_a_calendar");
      continue;
    }

    const component = property.value.trim().toUpperCase();
    if (property.name === "BEGIN") {
      if (open.length === 0) {
        if (component !== "VCALENDAR") throw new IcsFileError("not_a_calendar");
        calendars.push({ properties: [], events: [] });
      } else if (component === "VCALENDAR" || (component === "VEVENT" && open.length > 1)) {
        throw new IcsFileError("malformed");
      } else if (component === "VEVENT") {
        if (++eventCount > MAX_EVENTS) throw new IcsFileError("too_many_events");
        calendars[calendars.length - 1].events.push([]);
      }
      open.push(component);
    } else if (property.name === "END") {
      if (open.pop() !== component) throw new IcsFileError("malformed");
    } else if (open.length === 0) {
      if (calendars.length === 0) throw new IcsFileError("not_a_calendar");
    } else if (open.length === 1) {
      calendars[calendars.length - 1].properties.push(property);
    } else if (open.length === 2 && open[1] === "VEVENT") {
      const { events } = calendars[calendars.length - 1];
      events[events.length - 1].push(property);
    }
  }

  if (calendars.length === 0) throw new IcsFileError("not_a_calendar");
  if (open.length > 0) throw new IcsFileError("truncated");
  return { calendars, hasUncertainLetters };
}
