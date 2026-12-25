import type { IcsEvent, ParsedIcsFile } from "./types";

/** An imported row of `calendar_events`. Rows without an `icsUid` were made in the app. */
export type ExistingIcsEvent = IcsEvent & { id: string; deletedAt: Date | null };

export type IcsComparison = {
  added: IcsEvent[];
  /** `before` still has the old date, which decides whether a linked task may move. */
  changed: { before: ExistingIcsEvent; after: IcsEvent }[];
  unchanged: ExistingIcsEvent[];
  /**
   * Deleted by the user but still in the file. They stay deleted unless the user restores
   * them. `before` is null for a new changed occurrence of a series the user deleted.
   */
  stillDeleted: { before: ExistingIcsEvent | null; after: IcsEvent }[];
  /** No longer in the file. */
  removed: ExistingIcsEvent[];
  /** Missing from the file, but probably not removed by the school. Leave these alone. */
  kept: ExistingIcsEvent[];
};

const COMPARED_FIELDS = [
  "title",
  "description",
  "url",
  "isAllDay",
  "startDate",
  "endDate",
  "startsAt",
  "endsAt",
  "timezone",
  "rrule",
  "rruleUntilAt",
] as const satisfies readonly (keyof IcsEvent)[];

/**
 * Compares a re-uploaded file with the events already imported from the same calendar.
 * `existing` must include soft-deleted rows, or the events they stand for would come back.
 *
 * O(n + m) time and space for n existing events and m in the file: each side is looked up in
 * a hash map of the other. Comparing every pair would be O(n × m).
 */
export function compareIcsEvents(
  existing: ExistingIcsEvent[],
  file: Pick<ParsedIcsFile, "events" | "unreadableUids">,
  now: Date,
): IcsComparison {
  const result: IcsComparison = {
    added: [],
    changed: [],
    unchanged: [],
    stillDeleted: [],
    removed: [],
    kept: [],
  };

  const existingByKey = new Map(existing.map((event) => [identityKey(event), event]));
  const deletedSeries = new Set(
    existing
      .filter((event) => event.deletedAt && event.recurrenceId === "")
      .map((event) => event.icsUid),
  );
  const keysInFile = new Set<string>();
  for (const after of file.events) {
    const key = identityKey(after);
    keysInFile.add(key);
    const before = existingByKey.get(key) ?? null;
    if (before?.deletedAt || deletedSeries.has(after.icsUid)) {
      result.stillDeleted.push({ before, after });
    } else if (!before) {
      result.added.push(after);
    } else if (isSameEvent(before, after)) {
      result.unchanged.push(before);
    } else {
      result.changed.push({ before, after });
    }
  }

  const unreadable = new Set(file.unreadableUids);
  const hasAgedOut = agedOutCheck(existing, file.events, now);
  for (const event of existing) {
    if (event.deletedAt || keysInFile.has(identityKey(event))) continue;
    const isKept = unreadable.has(event.icsUid) || hasAgedOut(event);
    (isKept ? result.kept : result.removed).push(event);
  }
  return result;
}

/** Matches the unique index on `calendar_events`. A recurrence id never contains "|". */
const identityKey = (event: IcsEvent): string => `${event.recurrenceId}|${event.icsUid}`;

function isSameEvent(a: IcsEvent, b: IcsEvent): boolean {
  return (
    COMPARED_FIELDS.every((field) => comparable(a[field]) === comparable(b[field])) &&
    a.exdates.length === b.exdates.length &&
    a.exdates.every((date, i) => date === b.exdates[i])
  );
}

/** Two Date objects for the same instant are not `===`, but their timestamps are. */
const comparable = <T>(value: T | Date): T | number =>
  value instanceof Date ? value.getTime() : value;

/**
 * Calendar feeds cover a moving window, so last month's events drop out of the next export
 * without having been removed. A missing event has aged out if it ended both before now and
 * before the first dated event in the file.
 */
function agedOutCheck(
  existing: ExistingIcsEvent[],
  inFile: IcsEvent[],
  now: Date,
): (event: ExistingIcsEvent) => boolean {
  const uidsInFile = new Set(inFile.map((event) => event.icsUid));
  // A series and its changed occurrences are kept or removed together, so use the latest end:
  // an occurrence can be moved to after its series ends.
  const lastEnds = new Map<string, number>();
  for (const event of existing) {
    lastEnds.set(event.icsUid, Math.max(lastEnds.get(event.icsUid) ?? -Infinity, endOf(event)));
  }

  // A series often began long before the window, so only single events show where it starts.
  let windowStart = now.getTime();
  for (const event of inFile) {
    if (!event.rrule && !event.recurrenceId) windowStart = Math.min(windowStart, startOf(event));
  }

  return (event) => {
    // The series is still there without this changed occurrence, so the change was undone.
    if (event.recurrenceId && uidsInFile.has(event.icsUid)) return false;
    return (lastEnds.get(event.icsUid) ?? Infinity) < windowStart;
  };
}

/** All-day dates count as UTC here. Being off by some hours only matters at the window's edge. */
const startOf = (event: IcsEvent): number =>
  event.isAllDay ? Date.parse(event.startDate) : event.startsAt.getTime();

function endOf(event: IcsEvent): number {
  const end = event.isAllDay ? Date.parse(event.endDate) : event.endsAt.getTime();
  if (!event.rrule) return end;
  // With COUNT or no limit, we don't know when the series ends, so treat it as ongoing.
  if (!event.rruleUntilAt) return Infinity;
  // UNTIL limits when the last occurrence starts, and it can end later.
  const lastStart = event.isAllDay
    ? Date.parse(event.rruleUntilAt.toISOString().slice(0, 10))
    : event.rruleUntilAt.getTime();
  return lastStart + (end - startOf(event));
}
