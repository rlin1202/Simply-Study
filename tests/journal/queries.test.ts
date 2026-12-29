import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  createJournalEntry,
  deleteJournalEntry,
  getJournalEntry,
  listJournalEntries,
  saveJournalEntry,
  type JournalDraft,
} from "@/db/queries/journal";
import { journalEntries } from "@/db/schema";

import { testUserFactory } from "../users";

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
});

const DAY = "2026-12-25";
const draft = (bodyMd: string, extra: Partial<JournalDraft> = {}): JournalDraft => ({
  bodyMd,
  entryType: "freeform",
  moodLevel: null,
  ...extra,
});
const numbers = async (userId: string) =>
  (await listJournalEntries(userId)).map((entry) => entry.entryNumber);
const row = async (id: string) =>
  (await db.select().from(journalEntries).where(eq(journalEntries.id, id)))[0];

describe("listing", () => {
  it("returns only the user's newest entry when limited to one", async () => {
    await createJournalEntry(userA, DAY);
    const newest = await createJournalEntry(userA, DAY);
    await createJournalEntry(userB, DAY);

    expect((await listJournalEntries(userA, 1)).map(({ id }) => id)).toEqual([newest]);
  });

  it("gives the start of a long text on one line, without Markdown", async () => {
    const id = await createJournalEntry(userA, DAY);
    await saveJournalEntry(userA, id, 1, draft(`# Today\n\n**Tired** 😀 ${"word ".repeat(5000)}`));

    const [{ excerpt }] = await listJournalEntries(userA);
    expect(excerpt).toMatch(/^Today Tired 😀 word word .*…$/);
    expect(Array.from(excerpt).length).toBeLessThanOrEqual(141);
  });
});

describe("turning the page", () => {
  it("finds the entries around one, past deleted ones and never another user's", async () => {
    const first = await createJournalEntry(userA, "2026-12-01");
    const second = await createJournalEntry(userA, "2026-12-02");
    const third = await createJournalEntry(userA, "2026-12-03");
    for (let i = 0; i < 5; i++) await createJournalEntry(userB, DAY);
    await deleteJournalEntry(userA, second);

    expect(await getJournalEntry(userA, first)).toMatchObject({
      older: null,
      newer: { id: third, entryDate: "2026-12-03" },
    });
    expect(await getJournalEntry(userA, third)).toMatchObject({
      older: { id: first, entryDate: "2026-12-01" },
      newer: null,
    });
  });
});

describe("numbering", () => {
  it("counts from 1 for each user and lists the newest first", async () => {
    await createJournalEntry(userA, DAY);
    await createJournalEntry(userA, DAY);
    await createJournalEntry(userB, DAY);

    expect(await numbers(userA)).toEqual([2, 1]);
    expect(await numbers(userB)).toEqual([1]);
  });

  it("gives 8 entries created at once the numbers 1 to 8", async () => {
    await Promise.all(Array.from({ length: 8 }, () => createJournalEntry(userA, DAY)));

    expect(await numbers(userA)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it("does not renumber the others when one is deleted", async () => {
    await createJournalEntry(userA, DAY);
    const second = await createJournalEntry(userA, DAY);
    await createJournalEntry(userA, DAY);
    await deleteJournalEntry(userA, second);
    await createJournalEntry(userA, DAY);

    expect(await numbers(userA)).toEqual([4, 3, 1]);
  });
});

describe("saving", () => {
  it("stores the text, type and mood together, and moves the version on", async () => {
    const id = await createJournalEntry(userA, DAY);
    const saved = draft("Slept well today", { entryType: "daily_checkin", moodLevel: 4 });

    expect(await saveJournalEntry(userA, id, 1, saved)).toEqual({ status: "saved", version: 2 });

    expect(await getJournalEntry(userA, id)).toEqual({
      id,
      entryNumber: 1,
      entryDate: DAY,
      version: 2,
      draft: saved,
      older: null,
      newer: null,
    });
    expect(await listJournalEntries(userA)).toEqual([
      { id, entryNumber: 1, entryDate: DAY, entryType: "daily_checkin", moodLevel: 4, wordCount: 3, excerpt: "Slept well today" },
    ]);
  });

  it("returns the newer entry instead of overwriting it", async () => {
    const id = await createJournalEntry(userA, DAY);
    await saveJournalEntry(userA, id, 1, draft("Laptop"));

    expect(await saveJournalEntry(userA, id, 1, draft("Phone"))).toEqual({
      status: "conflict",
      version: 2,
      draft: draft("Laptop"),
    });
  });

  it("accepts a repeated save, but only if the mood matches too", async () => {
    const id = await createJournalEntry(userA, DAY);
    await saveJournalEntry(userA, id, 1, draft("Same"));

    expect(await saveJournalEntry(userA, id, 1, draft("Same"))).toEqual({
      status: "saved",
      version: 2,
    });
    expect(await saveJournalEntry(userA, id, 1, draft("Same", { moodLevel: 1 }))).toMatchObject({
      status: "conflict",
    });
  });
});

describe("tenant isolation", () => {
  it("shows User B none of User A's entries", async () => {
    const id = await createJournalEntry(userA, DAY);

    expect(await listJournalEntries(userB)).toEqual([]);
    expect(await getJournalEntry(userB, id)).toBeNull();
  });

  it("lets User B change none of User A's entries, and gives away no text", async () => {
    const id = await createJournalEntry(userA, DAY);
    await saveJournalEntry(userA, id, 1, draft("Private"));
    const before = await row(id);

    for (const version of [1, 2]) {
      expect(await saveJournalEntry(userB, id, version, draft("Changed"))).toEqual({
        status: "missing",
      });
    }
    expect(await deleteJournalEntry(userB, id)).toBe(false);

    expect(await row(id)).toEqual(before);
  });
});
