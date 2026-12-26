import type { IcsProperty } from "./content-lines";
import { IcsEventError } from "./types";
import { WINDOWS_ZONES } from "./windows-zones";

const SECOND = 1_000;
const DAY = 86_400_000;

/**
 * A date and time as read off a wall clock, stored as if it were UTC. It is not an instant
 * until a time zone is applied, but date arithmetic on it is exact because UTC has no DST.
 */
export type WallTime = number;

export type IcsMoment =
  | { isDate: true; date: string }
  | { isDate: false; instant: Date; wallTime: WallTime; timeZone: string };

export type IcsDuration = { days: number; seconds: number };

/** `YYYY-MM-DD` in UTC. */
export const toDateString = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const addDays = (date: string, days: number): string =>
  toDateString(Date.parse(date) + days * DAY);

/** Since 1973, every zone has changed its offset at the start of a minute. */
const OFFSET_STEP = 60_000;
const FIRST_CACHED_INSTANT = Date.UTC(1973, 0, 1);

/** About a thousand series of a semester, or a hundred that run for ten years. */
const MAX_COUNTED_DAYS_PER_FILE = 400_000;

/**
 * Finds time zones and converts wall times to instants. Create one per file: it caches a
 * formatter per zone, and a shared cache would let uploads grow the server's memory.
 */
export class TimeZones {
  private readonly names = new Map<string, string | null>();
  private skipChecksLeft = 50_000;
  private countedDaysLeft = MAX_COUNTED_DAYS_PER_FILE;
  private readonly formatters = new Map<string, Intl.DateTimeFormat>();
  /** Offsets by zone and minute. Asking a formatter is about 100 times slower. */
  private readonly offsets = new Map<string, Map<number, number>>();

  /**
   * Turns a TZID into an IANA name. Also accepts Windows names and prefixed ones such as
   * `/mozilla.org/20050126_1/America/New_York`. Returns null if the zone is unknown. The
   * file's own VTIMEZONE rules are not used, because expanding untrusted rules is risky.
   */
  find(tzid: string): string | null {
    let name = this.names.get(tzid);
    if (name === undefined) {
      name = this.lookUp(tzid.trim());
      this.names.set(tzid, name);
    }
    return name;
  }

  /** O(1): at most four time zone conversions. */
  toInstant(wallTime: WallTime, timeZone: string): Date {
    // The offset depends on the instant, which is what we are looking for. So try the offsets
    // in force a day before and a day after, which are the same unless a DST change is near.
    const before = wallTime - this.offsetAt(wallTime - DAY, timeZone);
    if (this.offsetAt(before, timeZone) === wallTime - before) return new Date(before);
    const after = wallTime - this.offsetAt(wallTime + DAY, timeZone);
    if (this.offsetAt(after, timeZone) === wallTime - after) return new Date(after);
    // The clock skipped this time. RFC 5545 says to use the offset from before the change.
    return new Date(before);
  }

  /** What a clock in the zone shows at an instant. The opposite of `toInstant`. */
  toWallTime(instant: Date, timeZone: string): WallTime {
    return instant.getTime() + this.offsetAt(instant.getTime(), timeZone);
  }

  /** Whether the clock jumps over this time, for example 2:30 when daylight saving time begins. */
  isSkipped(wallTime: WallTime, timeZone: string): boolean {
    return this.toWallTime(this.toInstant(wallTime, timeZone), timeZone) !== wallTime;
  }

  /**
   * Like `isSkipped`, for counting occurrences during an import. Each check is slow, and a
   * hostile file could ask for millions. After the limit the event is reported as unsupported,
   * because a guess could end its series on the wrong day.
   */
  isSkippedWithinBudget(wallTime: WallTime, timeZone: string): boolean {
    // UTC never skips a time, and all-UTC files are common.
    if (timeZone === "UTC") return false;
    if (this.skipChecksLeft === 0) throw new IcsEventError("unsupported_recurrence");
    this.skipChecksLeft--;
    return this.isSkipped(wallTime, timeZone);
  }

  /**
   * Call for each day that is looked at to find the end of a COUNT. One rule is quick, but a file
   * can hold thousands, and the server answers nobody else while it counts.
   */
  countDay = (): void => {
    if (this.countedDaysLeft === 0) throw new IcsEventError("unsupported_recurrence");
    this.countedDaysLeft--;
  };

  private lookUp(tzid: string): string | null {
    if (tzid.length > 255) return null;
    const windowsName = WINDOWS_ZONES.get(tzid);
    if (windowsName) return windowsName;
    const parts = tzid.split("/").filter(Boolean);
    // IANA names have one to three parts.
    for (let count = Math.min(3, parts.length); count > 0; count--) {
      const candidate = parts.slice(-count).join("/");
      // Skip offsets such as "+05:00", which Intl accepts but Postgres reads with the sign flipped.
      if (!/^[A-Za-z]/.test(candidate)) continue;
      try {
        // Intl ignores case. Without this, every spelling would keep a formatter of its own.
        return this.formatter(candidate.toLowerCase()).resolvedOptions().timeZone;
      } catch {
        // Not a zone. Try a shorter name.
      }
    }
    return null;
  }

  private formatter(timeZone: string): Intl.DateTimeFormat {
    let formatter = this.formatters.get(timeZone);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        calendar: "gregory",
        numberingSystem: "latn",
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      });
      this.formatters.set(timeZone, formatter);
    }
    return formatter;
  }

  /** How far the zone's wall clock is ahead of UTC at an instant, in milliseconds. */
  private offsetAt(instant: number, timeZone: string): number {
    if (timeZone === "UTC") return 0;
    if (instant < FIRST_CACHED_INSTANT) return this.readOffset(instant, timeZone);
    let offsets = this.offsets.get(timeZone);
    if (!offsets) this.offsets.set(timeZone, (offsets = new Map()));
    const step = Math.floor(instant / OFFSET_STEP);
    let offset = offsets.get(step);
    if (offset === undefined) {
      offset = this.readOffset(step * OFFSET_STEP, timeZone);
      offsets.set(step, offset);
    }
    return offset;
  }

  private readOffset(instant: number, timeZone: string): number {
    const parts: Record<string, number> = {};
    for (const { type, value } of this.formatter(timeZone).formatToParts(instant)) {
      parts[type] = Number(value);
    }
    const { year, month, day, hour, minute, second } = parts;
    return Date.UTC(year, month - 1, day, hour, minute, second) - instant;
  }
}

/** Reads `20250110`, `20250110T090000` or `20250110T090000Z`. Null if it isn't a real time. */
function readWallTime(value: string): { wallTime: WallTime; isDate: boolean; isUtc: boolean } | null {
  const match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(value.trim().toUpperCase());
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map((part) => Number(part ?? 0));
  if (year < 1900 || year > 2199 || hour > 23 || minute > 59 || second > 60) return null;
  const date = Date.UTC(year, month - 1, day);
  // Date.UTC rolls February 30 over to March, so check that the date survived.
  if (toDateString(date) !== `${match[1]}-${match[2]}-${match[3]}`) return null;
  return {
    // Second 60 is a leap second, which JavaScript and Postgres don't have.
    wallTime: date + ((hour * 60 + minute) * 60 + Math.min(second, 59)) * SECOND,
    isDate: match[4] === undefined,
    isUtc: match[7] !== undefined,
  };
}

/**
 * Reads one date or date-time. The shape of the value decides which, not the VALUE parameter,
 * which exporters often get wrong. Returns null if invalid, and throws if the zone is unknown.
 */
export function readMoment(
  value: string,
  params: IcsProperty["params"],
  zones: TimeZones,
  defaultTimeZone: string,
): IcsMoment | null {
  const read = readWallTime(value);
  if (!read) return null;
  if (read.isDate) return { isDate: true, date: toDateString(read.wallTime) };

  const tzid = params.get("TZID");
  const timeZone = read.isUtc ? "UTC" : tzid ? zones.find(tzid) : defaultTimeZone;
  if (!timeZone) throw new IcsEventError("unknown_time_zone");
  return {
    isDate: false,
    instant: zones.toInstant(read.wallTime, timeZone),
    wallTime: read.wallTime,
    timeZone,
  };
}

/** Reads a length such as `P1D` or `PT1H30M`. Null if it is invalid or negative. */
export function readDuration(value: string): IcsDuration | null {
  const match =
    /^\+?P(?=.)(?:(\d{1,5})W)?(?:(\d{1,5})D)?(?:T(?=.)(?:(\d{1,6})H)?(?:(\d{1,6})M)?(?:(\d{1,8})S)?)?$/.exec(
      value.trim().toUpperCase(),
    );
  if (!match) return null;
  const [weeks, days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return { days: weeks * 7 + days, seconds: (hours * 60 + minutes) * 60 + seconds };
}
