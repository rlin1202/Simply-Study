import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { createJournalEntryAction, deleteJournalEntryAction } from "@/app/(app)/journal/actions";
import { PUT } from "@/app/api/journal/[entryId]/route";
import { db } from "@/db";
import { createJournalEntry, getJournalEntry, listJournalEntries } from "@/db/queries/journal";
import { journalEntries } from "@/db/schema";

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
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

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
    const id = await createJournalEntry(userA, DAY);

    expect(await (await put(id, save())).json()).toEqual({ status: "saved", version: 2 });
    expect((await getJournalEntry(userA, id))?.draft).toEqual(save().draft);
  });

  it("does not let User B change or see User A's entry, whatever the body claims", async () => {
    const id = await createJournalEntry(userA, DAY);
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
    const id = await createJournalEntry(userA, DAY);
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
    const id = await createJournalEntry(userA, DAY);
    expect((await put(id, save(extra))).status).toBe(400);
    expect((await getJournalEntry(userA, id))?.version).toBe(1);
  });
});

describe("Server Actions", () => {
  it("dates a new entry in the student's timezone, not the server's", async () => {
    // Only the clock is fake. The database driver needs real timers.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T02:00:00Z") });
    session.timezone = "America/New_York";

    await expect(createJournalEntryAction()).rejects.toMatchObject({
      digest: expect.stringMatching(/;\/journal\/[0-9a-f-]{36};/),
    });
    // The list leaves blank ones out.
    await db.update(journalEntries).set({ bodyMd: "Text" }).where(eq(journalEntries.userId, userA));

    expect(await listJournalEntries(userA)).toMatchObject([{ entryNumber: 1, entryDate: DAY }]);
    expect(await listJournalEntries(userB)).toEqual([]);
  });

  it("deletes own entries only", async () => {
    const id = await createJournalEntry(userA, DAY);

    session.userId = userB;
    await deleteJournalEntryAction(id);
    expect(await getJournalEntry(userA, id)).not.toBeNull();

    session.userId = userA;
    await deleteJournalEntryAction("not-an-id");
    await deleteJournalEntryAction(id);
    expect(await getJournalEntry(userA, id)).toBeNull();
  });

  it("does nothing for a signed-out visitor", async () => {
    const id = await createJournalEntry(userA, DAY);
    session.userId = null;

    await expect(createJournalEntryAction()).rejects.toThrow("/login");
    await expect(deleteJournalEntryAction(id)).rejects.toThrow("/login");
    expect(await getJournalEntry(userA, id)).not.toBeNull();
    expect(await db.$count(journalEntries, eq(journalEntries.userId, userA))).toBe(1);
  });

  it("opens a blank entry again instead of adding another", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${DAY}T12:00:00Z`) });
    onTestFinished(() => void vi.useRealTimers());
    const id = await createJournalEntry(userA, DAY);
    await createJournalEntry(userB, DAY);

    await expect(createJournalEntryAction()).rejects.toMatchObject({
      digest: expect.stringContaining(`/journal/${id};`),
    });

    expect(await db.$count(journalEntries, eq(journalEntries.userId, userA))).toBe(1);
    expect(await db.$count(journalEntries, eq(journalEntries.userId, userB))).toBe(1);
  });
});
