/** Why a whole file was refused. Nothing in a refused file is imported. */
export type IcsFileErrorCode =
  | "too_large"
  | "not_a_calendar"
  // The end is missing, for example after an interrupted download.
  | "truncated"
  | "malformed"
  | "too_many_events";

/** Why one event was skipped, or imported incompletely. */
export type IcsIssueCode =
  | "missing_uid"
  | "invalid_uid"
  | "invalid_start"
  | "unknown_time_zone"
  | "invalid_recurrence"
  | "unsupported_recurrence"
  // Past MAX_SERIES. The other repeating events in the file are imported.
  | "too_many_series"
  // Another event in the file has the same UID and no higher SEQUENCE, but starts at another time.
  | "duplicate_uid"
  // The only code where the event is still imported: its extra RDATE dates are left out.
  | "extra_dates_ignored";

export type IcsIssue = {
  code: IcsIssueCode;
  /** Shown in the preview so the user can tell which event it was. */
  title: string;
  isImported: boolean;
};

export type AllDayTiming = {
  isAllDay: true;
  startDate: string;
  /** Exclusive, as in RFC 5545. */
  endDate: string;
  startsAt: null;
  endsAt: null;
  timezone: null;
};

export type TimedTiming = {
  isAllDay: false;
  startDate: null;
  endDate: null;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
};

export type EventTiming = AllDayTiming | TimedTiming;

/** One event from a file. Field names match the `calendar_events` columns. */
export type IcsEvent = EventTiming & {
  icsUid: string;
  /** '' for a normal event or series. Otherwise the original date or UTC instant it replaces. */
  recurrenceId: string;
  title: string;
  description: string | null;
  url: string | null;
  rrule: string | null;
  /** Last instant at which an occurrence may start. NULL if the series has no known end. */
  rruleUntilAt: Date | null;
  /** Sorted, without duplicates. Same format as `recurrenceId`. */
  exdates: string[];
};

export type ParsedIcsFile = {
  name: string | null;
  /** Series and normal events come before the changed occurrences that may belong to them. */
  events: IcsEvent[];
  issues: IcsIssue[];
  /** Events that are in the file but were skipped. A re-upload must not treat them as removed. */
  unreadableUids: string[];
  /** Whether the file isn't valid UTF-8, so that letters such as é can be wrong. */
  hasUncertainLetters: boolean;
};

export type IcsParseResult =
  | ({ ok: true } & ParsedIcsFile)
  | { ok: false; error: IcsFileErrorCode };

/** Stops the import of the whole file. Caught by `parseIcsFile`. */
export class IcsFileError extends Error {
  constructor(readonly code: IcsFileErrorCode) {
    super(code);
  }
}

/** Skips one event. Caught by `parseIcsFile`. */
export class IcsEventError extends Error {
  constructor(readonly code: IcsIssueCode) {
    super(code);
  }
}
