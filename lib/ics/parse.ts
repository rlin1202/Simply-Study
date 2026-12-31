import { readCalendars, type IcsCalendar, type IcsProperty } from "./content-lines";
import {
  MAX_CALENDAR_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_SERIES,
  MAX_TITLE_LENGTH,
  MAX_UID_LENGTH,
} from "./limits";
import { occurrenceKey, readExdates, readRule, sortUnique } from "./recurrence";
import { readLine, readText, readUrl, truncate, unescapeText } from "./text";
import { addDays, readDuration, readMoment, TimeZones, type IcsMoment } from "./time";
import {
  IcsEventError,
  IcsFileError,
  type EventTiming,
  type IcsEvent,
  type IcsIssue,
  type IcsParseResult,
  type ParsedIcsFile,
} from "./types";

type Context = { zones: TimeZones; defaultTimeZone: string };

/** One VEVENT whose identity is known but whose contents have not been read yet. */
type Candidate = Context & {
  properties: IcsProperty[];
  icsUid: string;
  recurrenceId: string;
  sequence: number;
  isCancelled: boolean;
};

/**
 * Turns an uploaded .ics file into events. The file is untrusted: a broken file returns
 * `ok: false`, and a broken event is skipped and listed in `issues`.
 *
 * `defaultTimeZone` is the user's IANA zone, for times that name no zone. An unknown one
 * throws a RangeError, because that is a bug in the caller and not a problem with the file.
 *
 * O(n) in the file size, plus sorting each event's excluded dates.
 */
export function parseIcsFile(
  bytes: Uint8Array,
  options: { defaultTimeZone: string },
): IcsParseResult {
  const zones = new TimeZones();
  const defaultTimeZone = zones.find(options.defaultTimeZone);
  if (!defaultTimeZone) throw new RangeError(`Unknown time zone: ${options.defaultTimeZone}`);

  try {
    const { calendars, hasUncertainLetters } = readCalendars(bytes);
    return { ok: true, hasUncertainLetters, ...readFile(calendars, { zones, defaultTimeZone }) };
  } catch (error) {
    if (error instanceof IcsFileError) return { ok: false, error: error.code };
    throw error;
  }
}

function readFile(calendars: IcsCalendar[], context: Context): Omit<ParsedIcsFile, "hasUncertainLetters"> {
  const issues: IcsIssue[] = [];
  const unreadableUids = new Set<string>();

  /** Runs `read` for one event, and records a problem instead of stopping the import. */
  const attempt = (properties: IcsProperty[], read: () => void) => {
    try {
      read();
    } catch (error) {
      if (!(error instanceof IcsEventError)) throw error;
      issues.push({ code: error.code, title: readTitle(properties), isImported: false });
      const uid = readUid(properties);
      if (uid) unreadableUids.add(uid);
    }
  };

  // Keep one version per event and occurrence, because the database allows only one.
  const newest = new Map<string, Candidate>();
  for (const calendar of calendars) {
    const calendarContext = withCalendarZone(calendar, context);
    const isCancellation = isValue(calendar.properties, "METHOD", "CANCEL");
    for (const properties of calendar.events) {
      attempt(properties, () => {
        const candidate = identify(properties, calendarContext, isCancellation);
        const key = `${candidate.recurrenceId}|${candidate.icsUid}`;
        const current = newest.get(key);
        if (current && isOtherEvent(current, candidate)) {
          const title = readTitle(current.properties);
          issues.push({ code: "duplicate_uid", title, isImported: false });
        }
        if (!current || candidate.sequence >= current.sequence) newest.set(key, candidate);
      });
    }
  }

  const series: IcsEvent[] = [];
  const occurrences: IcsEvent[] = [];
  let seriesCount = 0;
  const cancelledDates = new Map<string, string[]>();
  const cancelledUids = new Set<string>();
  for (const { icsUid, recurrenceId, isCancelled } of newest.values()) {
    if (!isCancelled) continue;
    if (!recurrenceId) {
      cancelledUids.add(icsUid);
      continue;
    }
    const dates = cancelledDates.get(icsUid);
    if (dates) dates.push(recurrenceId);
    else cancelledDates.set(icsUid, [recurrenceId]);
  }

  for (const candidate of newest.values()) {
    const { icsUid, recurrenceId, properties } = candidate;
    // Cancelling a series also cancels the occurrences that were changed before.
    if (candidate.isCancelled || cancelledUids.has(icsUid)) continue;
    attempt(properties, () => {
      const event = readEvent(candidate);
      if (event.rrule && ++seriesCount > MAX_SERIES) throw new IcsEventError("too_many_series");
      (recurrenceId ? occurrences : series).push(event);
      if (find(properties, "RDATE")) {
        issues.push({ code: "extra_dates_ignored", title: event.title, isImported: true });
      }
    });
  }

  // A cancelled occurrence is one more date that its series leaves out.
  for (const event of series) {
    const dates = cancelledDates.get(event.icsUid);
    if (dates && event.rrule) event.exdates = sortUnique([...event.exdates, ...dates]);
  }

  const name = calendars
    .map(({ properties }) => readLine(find(properties, "X-WR-CALNAME")?.value ?? ""))
    .find(Boolean);
  return {
    name: name ? truncate(name, MAX_CALENDAR_NAME_LENGTH) : null,
    events: [...series, ...occurrences],
    issues,
    unreadableUids: [...unreadableUids],
  };
}

/**
 * Whether two entries with one UID look like different events and not two versions of one. A newer
 * version has a higher SEQUENCE, and a repeated copy has the same start.
 */
const isOtherEvent = (a: Candidate, b: Candidate): boolean =>
  a.sequence === b.sequence &&
  !a.isCancelled &&
  !b.isCancelled &&
  find(a.properties, "DTSTART")?.value !== find(b.properties, "DTSTART")?.value;

const find = (properties: IcsProperty[], name: string): IcsProperty | undefined =>
  properties.find((property) => property.name === name);

const isValue = (properties: IcsProperty[], name: string, value: string): boolean =>
  find(properties, name)?.value.trim().toUpperCase() === value;

/** Not cleaned up like other text: that could turn two different UIDs into the same one. */
const readUid = (properties: IcsProperty[]): string =>
  unescapeText(find(properties, "UID")?.value ?? "");

const readTitle = (properties: IcsProperty[]): string =>
  truncate(readLine(find(properties, "SUMMARY")?.value ?? ""), MAX_TITLE_LENGTH) ||
  "Untitled event";

/** A calendar can name the zone for its times that have none. It wins over the user's. */
function withCalendarZone(calendar: IcsCalendar, context: Context): Context {
  const zone = find(calendar.properties, "X-WR-TIMEZONE")?.value;
  return {
    zones: context.zones,
    defaultTimeZone: (zone && context.zones.find(zone)) || context.defaultTimeZone,
  };
}

function identify(
  properties: IcsProperty[],
  context: Context,
  isCancellation: boolean,
): Candidate {
  const icsUid = readUid(properties);
  if (!icsUid.trim()) throw new IcsEventError("missing_uid");
  if (icsUid.length > MAX_UID_LENGTH || /[\u0000-\u001f\u007f]/.test(icsUid)) throw new IcsEventError("invalid_uid");

  let recurrenceId = "";
  const replaces = find(properties, "RECURRENCE-ID");
  if (replaces) {
    // RANGE=THISANDFUTURE changes the rest of the series, which one row can't express.
    if (replaces.params.has("RANGE")) throw new IcsEventError("unsupported_recurrence");
    const moment = readMoment(
      replaces.value,
      replaces.params,
      context.zones,
      context.defaultTimeZone,
    );
    if (!moment) throw new IcsEventError("invalid_recurrence");
    recurrenceId = occurrenceKey(moment);
  }

  return {
    ...context,
    properties,
    icsUid,
    recurrenceId,
    sequence: Number(find(properties, "SEQUENCE")?.value) || 0,
    isCancelled: isCancellation || isValue(properties, "STATUS", "CANCELLED"),
  };
}

function readEvent(candidate: Candidate): IcsEvent {
  const { properties, icsUid, recurrenceId, zones, defaultTimeZone } = candidate;
  const startProperty = find(properties, "DTSTART");
  const start =
    startProperty && readMoment(startProperty.value, startProperty.params, zones, defaultTimeZone);
  if (!start) throw new IcsEventError("invalid_start");

  const { timing, durationDays } = readTiming(properties, start, zones, defaultTimeZone);

  // A changed occurrence is a single event, so only a series can repeat.
  const rules = recurrenceId ? [] : properties.filter(({ name }) => name === "RRULE");
  if (rules.length > 1) throw new IcsEventError("unsupported_recurrence");
  const rule = rules.length === 1 ? readRule(rules[0].value, start, durationDays, zones) : null;
  const exdates = rule
    ? readExdates(
        properties.filter(({ name }) => name === "EXDATE"),
        start,
        zones,
        defaultTimeZone,
      )
    : [];

  const description = readText(find(properties, "DESCRIPTION")?.value ?? "");
  return {
    icsUid,
    recurrenceId,
    title: readTitle(properties),
    description: description ? truncate(description, MAX_DESCRIPTION_LENGTH) : null,
    url: readUrl(find(properties, "URL")?.value ?? ""),
    ...timing,
    rrule: rule?.rrule ?? null,
    rruleUntilAt: rule?.rruleUntilAt ?? null,
    exdates,
  };
}

/**
 * Works out when the event ends: DTEND, else DURATION, else the shortest event allowed. An
 * end that is invalid or before the start counts as missing, so the event is still imported.
 * `durationDays` has the days of a DURATION, which a series needs to end each occurrence.
 */
function readTiming(
  properties: IcsProperty[],
  start: IcsMoment,
  zones: TimeZones,
  defaultTimeZone: string,
): { timing: EventTiming; durationDays: number } {
  const endProperty = find(properties, "DTEND");
  const end =
    endProperty && readMoment(endProperty.value, endProperty.params, zones, defaultTimeZone);
  const duration = readDuration(find(properties, "DURATION")?.value ?? "");

  if (start.isDate) {
    let endDate = addDays(start.date, Math.max(1, duration?.days ?? 1));
    if (end?.isDate && end.date > start.date) endDate = end.date;
    return {
      timing: {
        isAllDay: true,
        startDate: start.date,
        endDate,
        startsAt: null,
        endsAt: null,
        timezone: null,
      },
      durationDays: 0,
    };
  }

  let endsAt = start.instant;
  let durationDays = 0;
  if (end && !end.isDate && end.instant >= start.instant) {
    endsAt = end.instant;
  } else if (duration) {
    // RFC 5545: days follow the calendar, so they can last 23 or 25 hours. Seconds are exact.
    const lastDay = zones.toInstant(start.wallTime + duration.days * 86_400_000, start.timeZone);
    endsAt = new Date(lastDay.getTime() + duration.seconds * 1_000);
    durationDays = duration.days;
  }
  return {
    timing: {
      isAllDay: false,
      startDate: null,
      endDate: null,
      startsAt: start.instant,
      endsAt,
      timezone: start.timeZone,
    },
    durationDays,
  };
}
