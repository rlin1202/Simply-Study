import type { IcsChange } from "@/lib/ics/changes";
import type { EventTiming, IcsFileErrorCode, IcsIssue, IcsIssueCode } from "@/lib/ics/types";

/** One row of the checklist, with only what the browser needs to show it. */
export type PreviewRow = {
  icsUid: string;
  kind: IcsChange["kind"];
  title: string;
  /** Such as "Mar 14, 2025, 9:00 AM". */
  when: string;
  /** The date before the change, if that is what changed. */
  previousWhen: string | null;
  repeats: boolean;
};

export type UploadPreview = {
  /** The name in the file, or the name of the file. */
  name: string;
  /** In date order. */
  rows: PreviewRow[];
  problems: { title: string; message: string }[];
  hasUncertainLetters: boolean;
};

/** O(n log n) for n rows, because of the sort. */
export function toPreviewRows(changes: IcsChange[], timeZone: string): PreviewRow[] {
  const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
  const moment = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone });
  // Node and browsers don't agree on which kind of space goes before "AM".
  const format = (timing: EventTiming) =>
    (timing.isAllDay
      ? day.format(new Date(timing.startDate))
      : moment.format(timing.startsAt)
    ).replace(/\s/g, " ");

  return changes
    .map((change) => {
      const { event, icsUid, kind, saved } = change;
      const when = format(event);
      const before = saved.find(({ after }) => after === event)?.before;
      const previousWhen = before ? format(before) : when;
      return {
        start: event.isAllDay ? Date.parse(event.startDate) : event.startsAt.getTime(),
        row: {
          icsUid,
          kind,
          title: event.title,
          when,
          previousWhen: kind === "changed" && previousWhen !== when ? previousWhen : null,
          repeats: event.rrule !== null,
        },
      };
    })
    .sort((a, b) => a.start - b.start)
    .map(({ row }) => row);
}

const ISSUE_MESSAGES: Record<IcsIssueCode, string> = {
  missing_uid: "It has no ID, so a later upload couldn't recognize it.",
  invalid_uid: "Its ID can't be used.",
  invalid_start: "Its date can't be read.",
  unknown_time_zone: "Its time zone is unknown.",
  invalid_recurrence: "Its repeat rule has a mistake.",
  unsupported_recurrence: "It repeats in a way that isn't supported yet.",
  too_many_series: "This file has more than 1,000 repeating events, which is the most it can have.",
  duplicate_uid: "Another event in the file has the same ID, and only the last one can be imported.",
  extra_dates_ignored: "It will be imported, but without its extra dates.",
};

export const describeProblems = (issues: IcsIssue[]): UploadPreview["problems"] =>
  issues.map(({ code, title }) => ({ title, message: ISSUE_MESSAGES[code] }));

export const FILE_ERRORS: Record<IcsFileErrorCode, string> = {
  too_large: "This file is too large. Export a shorter time span and try again.",
  not_a_calendar: "This isn't a calendar file. Choose a file that ends in .ics.",
  truncated: "This file is cut off, maybe by an interrupted download. Download it again.",
  malformed: "This calendar file is damaged. Export it again and retry.",
  too_many_events: "This file has more than 5,000 events. Export a shorter time span and try again.",
};
