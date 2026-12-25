import { MAX_URL_LENGTH } from "./limits";

const ESCAPES: Record<string, string> = { n: "\n", N: "\n", "\\": "\\", ",": ",", ";": ";" };

/** Undoes RFC 5545 escaping and changes nothing else. */
export const unescapeText = (value: string): string =>
  value.replace(/\\([nN,;\\])/g, (_, char: string) => ESCAPES[char]);

/** Reads text to display, without control characters. Postgres can't store NUL in text. */
export const readText = (value: string): string =>
  unescapeText(value)
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .trim();

/** Like `readText`, for values shown on one line. */
export const readLine = (value: string): string => readText(value).replace(/\s+/g, " ");

/** Shortens text to at most `max` UTF-16 units, without cutting an emoji in half. */
export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

/** Returns a normalized http(s) URL, or null. This keeps `javascript:` links out of the app. */
export function readUrl(value: string): string | null {
  const url = URL.parse(value.trim());
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return null;
  return url.href.length <= MAX_URL_LENGTH ? url.href : null;
}
