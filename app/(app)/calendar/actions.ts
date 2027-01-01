"use server";

import { refresh } from "next/cache";

import { createTaskFromEvent, deleteEvent, deleteOccurrence } from "@/db/queries/calendar";
import {
  deleteCalendar,
  editCalendar,
  getImportedEvents,
  importNewCalendar,
  listUploadedCalendars,
  setCalendarVisible,
  updateCalendar,
} from "@/db/queries/calendar-import";
import {
  createOwnEvent,
  getOwnEvent,
  updateOwnEvent,
  updateOwnOccurrence,
  type OwnEvent,
} from "@/db/queries/own-events";
import { isFull } from "@/db/queries/storage";
import { getUserId, requireProfile, requireUserId } from "@/lib/auth/session";
import { eventInputSchema, type EventInput } from "@/lib/calendar/event-input";
import { toTiming } from "@/lib/calendar/event-time";
import { toRule } from "@/lib/calendar/repeat";
import {
  calendarIdSchema,
  editCalendarSchema,
  eventIdSchema,
  importSchema,
  occurrenceSchema,
  previewSchema,
  visibleSchema,
} from "@/lib/calendar/input";
import {
  describeProblems,
  FILE_ERRORS,
  toPreviewRows,
  type UploadPreview,
} from "@/lib/calendar/upload-preview";
import { groupChanges } from "@/lib/ics/changes";
import { compareIcsEvents } from "@/lib/ics/compare";
import { MAX_CALENDAR_NAME_LENGTH } from "@/lib/ics/limits";
import { parseIcsFile } from "@/lib/ics/parse";
import { truncate } from "@/lib/ics/text";
import type { ParsedIcsFile } from "@/lib/ics/types";
import { fullMessage } from "@/lib/storage-limits";
import { CALENDAR_COLORS } from "@/lib/tasks/tag-colors";

import type { ActionError, ActionResult } from "../tasks/actions";

/*
 * Every action takes the user from the session and treats its arguments as unknown. An expected
 * problem is returned as a message, because Next.js hides the text of thrown errors in production.
 */

const NOT_FOUND = {
  ok: false,
  error: "This event is no longer there. It may have been changed in another tab.",
} as const;
const DONE = { ok: true, data: undefined } as const;

/**
 * "saved before" means that an earlier try had worked and only its answer got lost. This one then
 * changes nothing, because the calendar may have been edited in another tab since.
 */
type ImportOutcome = "saved before" | undefined;

/**
 * If the event already has a task, that is a success: a second click asked for the same thing. With
 * `occurrence`, the task is for that date of the series.
 */
export async function createTaskFromEventAction(
  eventId: unknown,
  occurrence: unknown = null,
): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = eventIdSchema.safeParse(eventId);
  const date = occurrenceSchema.nullable().safeParse(occurrence);
  if (!id.success || !date.success) return NOT_FOUND;

  const outcome = await createTaskFromEvent(userId, id.data, date.data ?? undefined);
  refresh();
  if (outcome === "full") return fail(fullMessage("tasks"));
  return outcome === "unavailable" ? NOT_FOUND : DONE;
}

// A form with text in it must stay open, so saving doesn't send the student to the login page.
const SIGNED_OUT: ActionError = {
  ok: false,
  error: "You're signed out. Sign in again in another tab, then come back and save.",
};
const CHANGED: ActionError = {
  ok: false,
  error:
    "This event was changed in another tab or on another device. Copy what you need, then close this and open the event again.",
};

export async function createEventAction(values: unknown): Promise<ActionResult> {
  const userId = await getUserId();
  if (!userId) return SIGNED_OUT;
  const input = readEvent(values);
  if (!input.ok) return input;
  const { data } = input;
  const result = toTiming(data, data.timeZone);
  if (!result.ok) return result;
  const rule = toRule(data.repeat, result.timing);
  if (!rule.ok) return rule;

  if (await isFull(userId, "events")) return fail(fullMessage("events"));
  await createOwnEvent(userId, textsOf(data), result.timing, rule);
  refresh();
  return DONE;
}

/**
 * Everything the edit form needs, such as the whole description. The calendar has its start. With
 * `occurrence`, it is one date of the series.
 */
export async function loadEventAction(
  eventId: unknown,
  occurrence: unknown = null,
): Promise<ActionResult<OwnEvent>> {
  const userId = await requireUserId();
  const id = eventIdSchema.safeParse(eventId);
  const date = occurrenceSchema.nullable().safeParse(occurrence);
  const event =
    id.success && date.success && (await getOwnEvent(userId, id.data, date.data ?? undefined));
  return event ? { ok: true, data: event } : NOT_FOUND;
}

/** `version` comes from `loadEventAction`. With `occurrence`, only that date of the series changes. */
export async function updateEventAction(
  eventId: unknown,
  values: unknown,
  version: unknown,
  occurrence: unknown = null,
): Promise<ActionResult> {
  const userId = await getUserId();
  if (!userId) return SIGNED_OUT;
  const id = eventIdSchema.safeParse(eventId);
  const date = occurrenceSchema.nullable().safeParse(occurrence);
  if (!id.success || !date.success) return NOT_FOUND;
  const input = readEvent(values);
  if (!input.ok) return input;
  const { data } = input;

  // Anything that is not a version matches none, so it can't be used to skip the check.
  const [seen, texts] = [String(version), textsOf(data)];
  const outcome =
    date.data === null
      ? await updateOwnEvent(userId, id.data, seen, texts, data, data.repeat, data.timeZone)
      : await updateOwnOccurrence(userId, id.data, date.data, seen, texts, data, data.timeZone);
  if (typeof outcome === "object") return outcome;
  if (outcome === "full") return fail(fullMessage("events"));
  if (outcome === "changed") return CHANGED;
  refresh();
  return outcome === "saved" ? DONE : NOT_FOUND;
}

const textsOf = ({ title, description, url }: EventInput) => ({
  title,
  description: description.trim() === "" ? null : description,
  url: url || null,
});

/** Which part of the form a value belongs to. */
const FIELDS: Record<string, string | undefined> = {
  title: "title",
  url: "url",
  startDay: "start",
  startTime: "start",
  endDay: "end",
  endTime: "end",
  repeat: "until",
};

function readEvent(values: unknown): ActionResult<EventInput> {
  const input = eventInputSchema.safeParse(values);
  if (input.success) return { ok: true, data: input.data };
  const [issue] = input.error.issues;
  return { ok: false, error: issue.message, field: FIELDS[issue.path[0]?.toString() ?? ""] };
}

/** With `occurrence`, only that date of the series goes. */
export async function deleteEventAction(
  eventId: unknown,
  occurrence: unknown = null,
): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = eventIdSchema.safeParse(eventId);
  const date = occurrenceSchema.nullable().safeParse(occurrence);
  if (!id.success || !date.success) return NOT_FOUND;

  if (date.data === null) {
    const isDeleted = await deleteEvent(userId, id.data);
    refresh();
    return isDeleted ? DONE : NOT_FOUND;
  }
  const outcome = await deleteOccurrence(userId, id.data, date.data);
  refresh();
  if (outcome === "full") return fail(fullMessage("events"));
  return outcome === "deleted" ? DONE : NOT_FOUND;
}

const fail = (error: string): ActionError => ({ ok: false, error });
const CALENDAR_GONE = fail("This calendar is no longer there. It may have been deleted in another tab.");

/**
 * Reads the file and lists what an import would do. Nothing is saved, and `importUploadAction`
 * reads the file again, so what the browser does with this answer can't change what is imported.
 */
export async function previewUploadAction(form: unknown): Promise<ActionResult<UploadPreview>> {
  const userId = await requireUserId();
  const input = previewSchema.safeParse(fieldsOf(form));
  if (!input.success) return fail(input.error.issues[0].message);
  const { file, calendarId } = input.data;
  // Say so before the student picks events for a calendar that can't be saved.
  if (calendarId === null && (await isFull(userId, "calendars"))) {
    return fail(fullMessage("calendars"));
  }

  const { timezone } = await requireProfile();
  const parsed = await readFile(file, timezone);
  if (!parsed.ok) return parsed;
  const existing = calendarId === null ? [] : await getImportedEvents(userId, calendarId);
  if (!existing) return CALENDAR_GONE;

  const changes = groupChanges(compareIcsEvents(existing, parsed.data, new Date()));
  return {
    ok: true,
    data: {
      name: parsed.data.name ?? nameOf(file),
      rows: toPreviewRows(changes, timezone),
      problems: describeProblems(parsed.data.issues),
      hasUncertainLetters: parsed.data.hasUncertainLetters,
    },
  };
}

/** Saves the ticked events. The browser sends the file again with only the ids of the rows. */
export async function importUploadAction(form: unknown): Promise<ActionResult<ImportOutcome>> {
  const userId = await requireUserId();
  const input = importSchema.safeParse(fieldsOf(form));
  if (!input.success) return fail(input.error.issues[0].message);
  const { file, calendarId, newId, name, update, restore } = input.data;

  const { timezone } = await requireProfile();
  const parsed = await readFile(file, timezone);
  if (!parsed.ok) return parsed;

  if (calendarId !== null) {
    const isUpdated = await updateCalendar(userId, calendarId, parsed.data, { update, restore });
    refresh();
    return isUpdated ? DONE : CALENDAR_GONE;
  }

  const events = parsed.data.events.filter(({ icsUid }) => update.has(icsUid));
  if (events.length === 0) return fail("Choose at least one event.");
  // Before the list, or an earlier try that finishes in between would only count as a full account.
  const isAtLimit = await isFull(userId, "calendars");
  const calendars = await listUploadedCalendars(userId);
  let isSaved = calendars.some(({ id }) => id === newId);
  if (!isSaved) {
    if (isAtLimit) return fail(fullMessage("calendars"));
    const colorToken = CALENDAR_COLORS[calendars.length % CALENDAR_COLORS.length];
    const calendar = { id: newId, name: name || nameOf(file), colorToken };
    if (await importNewCalendar(userId, calendar, events)) {
      refresh();
      return DONE;
    }
    isSaved = (await listUploadedCalendars(userId)).some(({ id }) => id === newId);
  }
  if (!isSaved) return fail("The events couldn't be saved. Close this and start the import again.");
  refresh();
  return { ok: true, data: "saved before" };
}

export async function setCalendarVisibleAction(
  calendarId: unknown,
  isVisible: unknown,
): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = calendarIdSchema.safeParse(calendarId);
  const visible = visibleSchema.safeParse(isVisible);
  if (!id.success || !visible.success) return CALENDAR_GONE;

  const isSaved = await setCalendarVisible(userId, id.data, visible.data);
  refresh();
  return isSaved ? DONE : CALENDAR_GONE;
}

/** Changes the name and the color. */
/** `values` has only what was changed: the name, the color or both. */
export async function editCalendarAction(
  calendarId: unknown,
  values: unknown,
): Promise<ActionResult> {
  const userId = await getUserId();
  if (!userId) return SIGNED_OUT;
  const id = calendarIdSchema.safeParse(calendarId);
  if (!id.success) return CALENDAR_GONE;
  const input = editCalendarSchema.partial().safeParse(values);
  if (!input.success) return fail(input.error.issues[0].message);

  const isSaved = await editCalendar(userId, id.data, input.data);
  refresh();
  return isSaved ? DONE : CALENDAR_GONE;
}

export async function deleteCalendarAction(calendarId: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = calendarIdSchema.safeParse(calendarId);
  if (!id.success) return CALENDAR_GONE;

  const isDeleted = await deleteCalendar(userId, id.data);
  refresh();
  return isDeleted ? DONE : CALENDAR_GONE;
}

const fieldsOf = (form: unknown) => (form instanceof FormData ? readForm(form) : null);

/** An empty field means that there is no calendar yet. */
const readForm = (form: FormData) => ({
  ...Object.fromEntries(form),
  calendarId: form.get("calendarId") || null,
});

async function readFile(file: File, timezone: string): Promise<ActionResult<ParsedIcsFile>> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parseIcsFile(bytes, { defaultTimeZone: timezone });
  if (!parsed.ok) return fail(FILE_ERRORS[parsed.error]);
  // Updating a calendar from an empty file would remove everything in it.
  if (parsed.events.length === 0) {
    return fail(
      parsed.issues.length === 0
        ? "This file has no events."
        : "None of the events in this file can be read.",
    );
  }
  return { ok: true, data: parsed };
}

/** The name of the file without its ending. */
const nameOf = (file: File) =>
  truncate(
    file.name.replaceAll("\0", "").replace(/\.ics$/i, "").trim() || "Imported calendar",
    MAX_CALENDAR_NAME_LENGTH,
  );
