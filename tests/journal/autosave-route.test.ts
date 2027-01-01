import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createJournalEntryAction, deleteJournalEntryAction, writeAboutSessionAction } from "@/app/(app)/journal/actions";
import { PUT } from "@/app/api/journal/[entryId]/route";
import { db } from "@/db";
import { getJournalEntry, listJournalEntries } from "@/db/queries/journal";
import { focusSessions, journalEntries } from "@/db/schema";

import { blankEntry } from "../blank-documents";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null, timezone: "UTC" }));
vi.mock("@/lib/auth/session", () => {
  const requireUserId = async () => {
    if (!session.userId) throw new Error("redirect to /login");
    return session.userId;
  };
  return {
    getUserId: async () => session.userId,
    requireUserId,
    requireProfile: async () => ({ userId: await requireUserId(), timezone: session.timezone }),
  };
});

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
  session.timezone = "UTC";
});
afterEach(() => vi.useRealTimers());

const DAY = "2026-12-25";
const put = (entryId: string, body: unknown) =>
  PUT(
    new Request("http://localhost/api/journal", { method: "PUT", body: JSON.stringify(body) }),
    { params: Promise.resolve({ entryId }) },
  );
const save = (extra: object = {}, baseVersion = 1) => ({
  baseVersion,
  draft: { bodyMd: "Text", entryType: "daily_checkin", moodLevel: 4, ...extra },
});

describe("PUT /api/journal/[entryId]", () => {
  it("saves the text, type and mood", async () => {
    const id = await blankEntry(userA, DAY);

    expect(await (await put(id, save())).json()).toEqual({ status: "saved", version: 2 });
    expect((await getJournalEntry(userA, id))?.draft).toEqual({ ...save().draft, taskId: null });
  });

  it("does not let User B change or see User A's entry, whatever the body claims", async () => {
    const id = await blankEntry(userA, DAY);
    await put(id, save({ bodyMd: "Private" }));
    const before = await getJournalEntry(userA, id);

    session.userId = userB;
    for (const version of [1, 2]) {
      const answer = await put(id, { ...save({}, version), userId: userA });
      expect(await answer.json()).toEqual({ status: "missing" });
    }
    expect(await getJournalEntry(userA, id)).toEqual(before);
  });

  it("answers 401 without a session", async () => {
    const id = await blankEntry(userA, DAY);
    session.userId = null;
    expect((await put(id, save())).status).toBe(401);
  });

  it.each([
    ["a mood of 0", { moodLevel: 0 }],
    ["a mood of 6", { moodLevel: 6 }],
    ["half a mood", { moodLevel: 2.5 }],
    ["an unknown type", { entryType: "dream" }],
    ["no text", { bodyMd: undefined }],
  ])("answers 400 for %s", async (_, extra) => {
    const id = await blankEntry(userA, DAY);
    expect((await put(id, save(extra))).status).toBe(400);
    expect((await getJournalEntry(userA, id))?.version).toBe(1);
  });
});

it.each([undefined, "2026-02-30", "0001-01-01", 5])("creates no entry with the day %s", async (day) => {
  const id = randomUUID();
  expect((await put(id, { ...save({}, 0), owner: userA, day })).status).toBe(400);
  expect(await getJournalEntry(userA, id)).toBeNull();
});

it("creates no entry for User B from a tab that User A left open", async () => {
  const id = randomUUID();
  session.userId = userB;
  expect((await put(id, { ...save({}, 0), owner: userA, day: DAY })).status).toBe(401);
  expect(await db.$count(journalEntries, eq(journalEntries.id, id))).toBe(0);
});

describe("writing about a focus session", () => {
  const sessionOf = async (userId: string) =>
    (await db.insert(focusSessions).values({ userId, mode: "pomodoro", status: "completed" }).returning())[0].id;
  const openedBy = async (sessionId: string) =>
    (await writeAboutSessionAction(sessionId).catch((error) => error)).digest.split(";")[2] as string;

  it("opens a new entry whose first save links it, and after that the same one", async () => {
    const sessionId = await sessionOf(userA);
    await sessionOf(userA);
    const address = new URL(await openedBy(sessionId), "http://localhost");
    const [id, day, about] = [address.pathname.slice("/journal/".length), address.searchParams.get("new"), address.searchParams.get("session")];
    expect(about).toBe(sessionId);

    const body = { ...save({}, 0), owner: userA, day, session: about };
    expect(await (await put(id, body)).json()).toEqual({ status: "saved", version: 2 });
    expect((await getJournalEntry(userA, id))?.focusSession?.id).toBe(sessionId);
    expect(await openedBy(sessionId)).toBe(`/journal/${id}`);
  });

  it("never leads to another student's entry, and never links their session", async () => {
    const sessionId = await sessionOf(userA);
    const id = randomUUID();
    await put(id, { ...save({}, 0), owner: userA, day: DAY, session: sessionId });

    session.userId = userB;
    expect(await openedBy(sessionId)).not.toContain(id);
    const theirs = randomUUID();
    await put(theirs, { ...save({}, 0), owner: userB, day: DAY, session: sessionId });
    expect(await getJournalEntry(userB, theirs)).toMatchObject({ focusSession: null, draft: { bodyMd: "Text" } });
  });

  it("refuses what is no id, and a signed-out visitor", async () => {
    await expect(writeAboutSessionAction("no-id")).rejects.toThrow();
    session.userId = null;
    await expect(writeAboutSessionAction(randomUUID())).rejects.toThrow("/login");
  });
});

describe("Server Actions", () => {
  it("dates a new entry in the student's timezone, not the server's", async () => {
    // Only the clock is fake. The database driver needs real timers.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T02:00:00Z") });
    session.timezone = "America/New_York";

    const { digest } = await createJournalEntryAction().catch((error) => error);
    const [, id, day] = /;\/journal\/([0-9a-f-]{36})\?new=([\d-]+);/.exec(digest)!;
    expect(day).toBe(DAY);
    expect(await db.$count(journalEntries, eq(journalEntries.userId, userA))).toBe(0);

    // Saved after midnight, it is still the entry of the day it was opened on.
    vi.setSystemTime(new Date("2026-12-26T06:00:00Z"));
    expect(await (await put(id, { ...save({}, 0), owner: userA, day })).json()).toEqual({ status: "saved", version: 2 });
    expect(await listJournalEntries(userA)).toMatchObject([{ entryNumber: 1, entryDate: DAY }]);
    expect(await listJournalEntries(userB)).toEqual([]);
  });

  it("deletes own entries only", async () => {
    const id = await blankEntry(userA, DAY);

    session.userId = userB;
    await deleteJournalEntryAction(id);
    expect(await getJournalEntry(userA, id)).not.toBeNull();

    session.userId = userA;
    await deleteJournalEntryAction("not-an-id");
    await deleteJournalEntryAction(id);
    expect(await getJournalEntry(userA, id)).toBeNull();
  });

  it("does nothing for a signed-out visitor", async () => {
    const id = await blankEntry(userA, DAY);
    session.userId = null;

    await expect(createJournalEntryAction()).rejects.toThrow("/login");
    await expect(deleteJournalEntryAction(id)).rejects.toThrow("/login");
    expect(await getJournalEntry(userA, id)).not.toBeNull();
    expect(await db.$count(journalEntries, eq(journalEntries.userId, userA))).toBe(1);
  });
});
