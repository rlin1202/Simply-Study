import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteCalendarAction,
  editCalendarAction,
  importUploadAction,
  previewUploadAction,
  setCalendarVisibleAction,
} from "@/app/(app)/calendar/actions";
import { db } from "@/db";
import { listMonthEvents } from "@/db/queries/calendar";
import { listUploadedCalendars } from "@/db/queries/calendar-import";
import { calendarSources } from "@/db/schema";
import { monthGrid } from "@/lib/calendar/month";
import { MAX_FILE_BYTES } from "@/lib/ics/limits";

import { collide } from "../db/race";
import { vcalendar, vevent } from "../ics/helpers";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => {
  const requireUserId = async () => {
    if (!session.userId) throw new Error("redirect to /login");
    return session.userId;
  };
  return {
    requireUserId,
    getUserId: async () => session.userId,
    requireProfile: async () => ({ userId: await requireUserId(), timezone: "America/New_York" }),
  };
});
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

const event = (uid: string, start: string, ...lines: string[]) =>
  vevent(`UID:${uid}`, `SUMMARY:${uid}`, `DTSTART:${start}`, ...lines);
const file = (...lines: string[]) => new File([vcalendar(...lines)], "Fall 2025.ics");

function form(fields: Record<string, unknown>) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ calendarId: "", name: "", update: [], restore: [], ...fields })) {
    if (value instanceof File || typeof value === "string") data.set(name, value);
    else data.set(name, JSON.stringify(value));
  }
  return data;
}
const titles = async (userId: string) =>
  (await listMonthEvents(userId, monthGrid("2025-03-14"), "UTC")).map(({ title }) => title).sort();

async function importAsA() {
  session.userId = userA;
  const upload = file(event("essay", "20250314"), event("quiz", "20250320"));
  expect(await importUploadAction(form({ file: upload, update: ["essay", "quiz"] }))).toMatchObject({ ok: true });
  return (await listUploadedCalendars(userA))[0].id;
}

describe("previewing", () => {
  it("lists the events by date and the problems, and saves nothing", async () => {
    const upload = file(
      "X-WR-CALNAME:Biology 101",
      event("quiz", "20250320T140000Z"),
      event("lecture", "20250303", "RRULE:FREQ=WEEKLY"),
      vevent("UID:broken", "SUMMARY:Broken", "DTSTART:soon"),
    );
    expect(await previewUploadAction(form({ file: upload }))).toEqual({
      ok: true,
      data: {
        name: "Biology 101",
        rows: [
          { icsUid: "lecture", kind: "new", title: "lecture", when: "Mar 3, 2025", previousWhen: null, repeats: true },
          { icsUid: "quiz", kind: "new", title: "quiz", when: "Mar 20, 2025, 10:00 AM", previousWhen: null, repeats: false },
        ],
        problems: [{ title: "Broken", message: "Its date can't be read." }],
        hasUncertainLetters: false,
      },
    });
    expect(await listUploadedCalendars(userA)).toEqual([]);
  });

  it("shows what a newer file changes", async () => {
    const calendarId = await importAsA();
    const newer = file(event("essay", "20250315"), event("lab", "20250322"));
    expect(await previewUploadAction(form({ file: newer, calendarId }))).toMatchObject({
      data: {
        rows: [
          { icsUid: "essay", kind: "changed", when: "Mar 15, 2025", previousWhen: "Mar 14, 2025" },
          { icsUid: "quiz", kind: "removed" },
          { icsUid: "lab", kind: "new" },
        ],
      },
    });
  });
});

describe("importing", () => {
  it("saves only the ticked events, under the chosen name", async () => {
    const upload = file(event("essay", "20250314"), event("quiz", "20250320"));
    await importUploadAction(form({ file: upload, name: " Biology ", update: ["quiz", "made up"] }));
    expect(await titles(userA)).toEqual(["quiz"]);
    expect(await listUploadedCalendars(userA)).toMatchObject([{ name: "Biology", colorToken: "info" }]);
  });

  it("names a calendar after its file, and gives the next one another color", async () => {
    await importAsA();
    await importAsA();
    expect(await listUploadedCalendars(userA)).toMatchObject([{ name: "Fall 2025" }, { name: "Fall 2025" }]);
    expect(new Set((await listUploadedCalendars(userA)).map((row) => row.colorToken)).size).toBe(2);
  });

  it("adds a calendar once when the answer to the first try got lost", async () => {
    const newId = randomUUID();
    const upload = file(event("essay", "20250314"), event("quiz", "20250320"));
    const send = (...update: string[]) => importUploadAction(form({ file: upload, newId, name: "Fall", update }));
    expect(await send("essay")).toEqual({ ok: true, data: undefined });
    await editCalendarAction(newId, { name: "Biology", colorToken: "warning" });

    // Changes nothing, also not what was edited since.
    expect(await send("essay", "quiz")).toEqual({ ok: true, data: "saved before" });
    expect(await titles(userA)).toEqual(["essay"]);
    expect(await listUploadedCalendars(userA)).toMatchObject([{ id: newId, name: "Biology" }]);
  });

  it("waits for a first try that is still being saved", async () => {
    const newId = randomUUID();
    const upload = form({ file: file(event("essay", "20250314")), newId, update: ["essay"] });
    const result = await collide(
      (tx) => tx.insert(calendarSources).values({ id: newId, userId: userA, name: "Fall", kind: "ics_upload", colorToken: "info" }),
      () => importUploadAction(upload),
    );
    expect(result).toEqual({ ok: true, data: "saved before" });
    expect(await listUploadedCalendars(userA)).toHaveLength(1);
    expect(await titles(userA)).toEqual([]);
  });

  it("updates a calendar in place", async () => {
    const calendarId = await importAsA();
    const newer = file(event("essay", "20250315"), event("lab", "20250322"));
    const result = await importUploadAction(form({ file: newer, calendarId, update: ["quiz", "lab"] }));
    expect(result).toMatchObject({ ok: true });
    expect(await titles(userA)).toEqual(["essay", "lab"]);
    expect(await listUploadedCalendars(userA)).toHaveLength(1);
  });
});

describe("managing a calendar", () => {
  it("hides and shows its events", async () => {
    const calendarId = await importAsA();
    expect(await setCalendarVisibleAction(calendarId, false)).toMatchObject({ ok: true });
    expect(await titles(userA)).toEqual([]);
    expect(await setCalendarVisibleAction(calendarId, true)).toMatchObject({ ok: true });
    expect(await titles(userA)).toEqual(["essay", "quiz"]);
  });

  it("deletes it once", async () => {
    const calendarId = await importAsA();
    expect(await deleteCalendarAction(calendarId)).toMatchObject({ ok: true });
    expect(await listUploadedCalendars(userA)).toEqual([]);
    expect(await deleteCalendarAction(calendarId)).toMatchObject({ ok: false });
  });

  it("changes only what was sent, so an old tab can't undo another", async () => {
    const calendarId = await importAsA();
    for (const values of [{ colorToken: "warning" }, { name: "Biology" }, {}]) {
      expect(await editCalendarAction(calendarId, values)).toMatchObject({ ok: true });
    }
    expect(await listUploadedCalendars(userA)).toMatchObject([{ name: "Biology", colorToken: "warning" }]);
  });

  it("gives it another name and color, which a newer file keeps", async () => {
    const calendarId = await importAsA();
    const values = { name: "  Biology  ", colorToken: "warning" };
    expect(await editCalendarAction(calendarId, values)).toMatchObject({ ok: true });
    const upload = file(event("other", "20250314"));
    await importUploadAction(form({ file: upload, calendarId, name: "Canvas", update: ["other"] }));
    expect(await listUploadedCalendars(userA)).toEqual([
      { id: calendarId, name: "Biology", colorToken: "warning", isVisible: true },
    ]);
  });

  it.each([
    ["no name", { name: " ", colorToken: "info" }],
    ["a name that is too long", { name: "a".repeat(101), colorToken: "info" }],
    ["the color of late tasks", { name: "Biology", colorToken: "danger" }],
    ["a made-up color", { name: "Biology", colorToken: "#ff0000" }],
    ["nothing", null],
  ])("refuses %s", async (_, values) => {
    const calendarId = await importAsA();
    const before = await listUploadedCalendars(userA);
    expect(await editCalendarAction(calendarId, values)).toMatchObject({ ok: false });
    expect(await listUploadedCalendars(userA)).toEqual(before);
  });

  it("refuses arguments of the wrong type", async () => {
    const calendarId = await importAsA();
    expect(await setCalendarVisibleAction(calendarId, "no")).toMatchObject({ ok: false });
    expect(await setCalendarVisibleAction({}, false)).toMatchObject({ ok: false });
    expect(await deleteCalendarAction(undefined)).toMatchObject({ ok: false });
    expect(await titles(userA)).toEqual(["essay", "quiz"]);
  });
});

describe("tenant isolation", () => {
  it("gives User B no way to see or change User A's calendar", async () => {
    const calendarId = await importAsA();
    session.userId = userB;
    const upload = file(event("other", "20250314"));
    const refused = { ok: false, error: expect.stringContaining("no longer there") };
    expect(await previewUploadAction(form({ file: upload, calendarId }))).toEqual(refused);
    expect(
      await importUploadAction(form({ file: upload, calendarId, update: ["other", "essay", "quiz"] })),
    ).toEqual(refused);
    expect(await setCalendarVisibleAction(calendarId, false)).toEqual(refused);
    expect(await editCalendarAction(calendarId, { name: "Mine", colorToken: "info" })).toEqual(refused);
    expect(await deleteCalendarAction(calendarId)).toEqual(refused);
    // Not as the id of a new calendar either.
    expect(await importUploadAction(form({ file: upload, newId: calendarId, update: ["other"] }))).toEqual({
      ok: false,
      error: expect.stringContaining("couldn't be saved"),
    });

    expect(await titles(userA)).toEqual(["essay", "quiz"]);
    expect(await db.select().from(calendarSources).where(eq(calendarSources.userId, userB))).toEqual([]);
  });

  it("refuses a visitor who is signed out", async () => {
    session.userId = null;
    const upload = form({ file: file(event("essay", "20250314")), update: ["essay"] });
    await expect(previewUploadAction(upload)).rejects.toThrow("/login");
    await expect(importUploadAction(upload)).rejects.toThrow("/login");
    await expect(setCalendarVisibleAction("x", false)).rejects.toThrow("/login");
    await expect(deleteCalendarAction("x")).rejects.toThrow("/login");
    expect(await editCalendarAction("x", { name: "Biology", colorToken: "info" })).toMatchObject({ ok: false });
  });
});

describe("files and arguments that can't be used", () => {
  const good = file(event("essay", "20250314"));
  it.each([
    ["no form", null, "expected object"],
    ["no file", form({}), "Choose an .ics file"],
    ["an empty file", form({ file: new File([], "a.ics") }), "Choose an .ics file"],
    ["a huge file", form({ file: new File([new Uint8Array(MAX_FILE_BYTES + 1)], "a.ics") }), "larger than 2 MB"],
    ["another type of file", form({ file: new File(["%PDF"], "a.pdf") }), "isn't a calendar file"],
    ["a calendar without events", form({ file: file() }), "no events"],
    ["a made-up calendar id", form({ file: good, calendarId: "x" }), "Choose where"],
  ])("explains %s", async (_, data, message) => {
    const refused = { ok: false, error: expect.stringContaining(message) };
    expect(await previewUploadAction(data)).toEqual(refused);
    expect(await importUploadAction(data)).toEqual(refused);
  });

  it.each([
    ["nothing ticked", {}, "at least one"],
    ["ticks that aren't a list", { update: "[" }, "can't be read"],
    ["a name that is too long", { update: ["essay"], name: "x".repeat(101) }, "100 characters"],
  ])("refuses to import with %s", async (_, fields, message) => {
    expect(await importUploadAction(form({ file: good, ...fields }))).toEqual({
      ok: false,
      error: expect.stringContaining(message),
    });
    expect(await listUploadedCalendars(userA)).toEqual([]);
  });
});
