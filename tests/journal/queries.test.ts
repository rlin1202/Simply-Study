import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  deleteJournalEntry,
  getJournalEntry,
  listBlankEntries,
  listJournalEntries,
  newJournalEntry,
  saveJournalEntry,
  type JournalDraft,
} from "@/db/queries/journal";
import { journalEntries } from "@/db/schema";

import { blankEntry } from "../blank-documents";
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
async function writeEntry(userId: string, day: string) {
  const id = randomUUID();
  await saveJournalEntry(userId, id, 0, draft("Text"), day);
  return id;
}
const row = async (id: string) =>
  (await db.select().from(journalEntries).where(eq(journalEntries.id, id)))[0];

describe("listing", () => {
  it("returns only the user's newest entry when limited to one", async () => {
    await writeEntry(userA, DAY);
    const newest = await writeEntry(userA, DAY);
    await writeEntry(userB, DAY);

    expect((await listJournalEntries(userA, 1)).map(({ id }) => id)).toEqual([newest]);
  });

  it("gives the start of a long text on one line, without Markdown", async () => {
    const id = await blankEntry(userA, DAY);
    await saveJournalEntry(userA, id, 1, draft(`# Today\n\n**Tired** 😀 ${"word ".repeat(5000)}`));

    const [{ excerpt }] = await listJournalEntries(userA);
    expect(excerpt).toMatch(/^Today Tired 😀 word word .*…$/);
    expect(Array.from(excerpt).length).toBeLessThanOrEqual(141);
  });
});

describe("turning the page", () => {
  it("finds the entries around one, past deleted ones and never another user's", async () => {
    const first = await writeEntry(userA, "2026-12-01");
    const second = await writeEntry(userA, "2026-12-02");
    const third = await writeEntry(userA, "2026-12-03");
    for (let i = 0; i < 5; i++) await writeEntry(userB, DAY);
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
    await writeEntry(userA, DAY);
    await writeEntry(userA, DAY);
    await writeEntry(userB, DAY);

    expect(await numbers(userA)).toEqual([2, 1]);
    expect(await numbers(userB)).toEqual([1]);
  });

  it("gives 8 entries created at once the numbers 1 to 8", async () => {
    await Promise.all(Array.from({ length: 8 }, () => writeEntry(userA, DAY)));

    expect(await numbers(userA)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it("does not renumber the others when one is deleted", async () => {
    await writeEntry(userA, DAY);
    const second = await writeEntry(userA, DAY);
    await writeEntry(userA, DAY);
    await deleteJournalEntry(userA, second);
    await writeEntry(userA, DAY);

    expect(await numbers(userA)).toEqual([4, 3, 1]);
  });
});

describe("a blank entry", () => {
  it("is in no list, and turning the page skips it", async () => {
    const first = await writeEntry(userA, "2026-12-01");
    const blank = await blankEntry(userA, "2026-12-02");
    const last = await writeEntry(userA, "2026-12-03");
    const other = await blankEntry(userB, DAY);

    expect(await numbers(userA)).toEqual([3, 1]);
    expect((await getJournalEntry(userA, first))?.newer?.id).toBe(last);
    expect((await getJournalEntry(userA, last))?.older?.id).toBe(first);
    expect(await listBlankEntries(userA)).toEqual([{ id: blank }]);
    expect(await listBlankEntries(userB)).toEqual([{ id: other }]);
    // For a full account.
    expect((await listJournalEntries(userA, undefined, true)).map(({ id }) => id)).toEqual([last, blank, first]);
  });

  it("can be found however many there are", async () => {
    for (let i = 0; i < 25; i++) await blankEntry(userA, DAY);
    expect(await listBlankEntries(userA)).toHaveLength(25);
  });
});

describe("saving", () => {
  it("stores the text, type and mood together, and moves the version on", async () => {
    const id = await blankEntry(userA, DAY);
    const saved = draft("Slept well today", { entryType: "daily_checkin", moodLevel: 4 });

    expect(await saveJournalEntry(userA, id, 1, saved)).toEqual({ status: "saved", version: 2 });

    expect(await getJournalEntry(userA, id)).toEqual({
      id,
      owner: userA,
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
    const id = await blankEntry(userA, DAY);
    await saveJournalEntry(userA, id, 1, draft("Laptop"));

    expect(await saveJournalEntry(userA, id, 1, draft("Phone"))).toEqual({
      status: "conflict",
      version: 2,
      draft: draft("Laptop"),
    });
  });

  it("accepts a repeated save, but only if the mood matches too", async () => {
    const id = await blankEntry(userA, DAY);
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
    const id = await writeEntry(userA, DAY);

    expect(await listJournalEntries(userB)).toEqual([]);
    expect(await getJournalEntry(userB, id)).toBeNull();
  });

  it("lets User B change none of User A's entries, and gives away no text", async () => {
    const id = await blankEntry(userA, DAY);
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

describe("the first save", () => {
  it("creates the entry with the day that it was opened on", async () => {
    const id = randomUUID();
    const mood = draft("", { moodLevel: 2 });
    expect(await saveJournalEntry(userA, id, 0, mood, DAY)).toEqual({ status: "saved", version: 2 });
    expect(await getJournalEntry(userA, id)).toMatchObject({ entryNumber: 1, entryDate: DAY, version: 2, draft: mood });
    // A mood without text isn't blank.
    expect(await listBlankEntries(userA)).toEqual([]);
  });

  it("creates one entry from 8 tries at once, without a gap in the numbers", async () => {
    const id = randomUUID();
    const save = (text: string) => saveJournalEntry(userA, id, 0, draft(text), DAY);
    const same = await Promise.all(Array.from({ length: 8 }, () => save("Text")));
    expect(same).toEqual(same.map(() => ({ status: "saved", version: 2 })));
    expect(await save("Other tab")).toEqual({ status: "conflict", version: 2, draft: draft("Text") });
    await writeEntry(userA, DAY);
    expect(await numbers(userA)).toEqual([2, 1]);
  });

  it("is the only one that creates, so a deleted entry doesn't come back", async () => {
    const id = await writeEntry(userA, DAY);
    await deleteJournalEntry(userA, id);
    expect(await saveJournalEntry(userA, id, 2, draft("Late"), DAY)).toEqual({ status: "missing" });
    expect(await getJournalEntry(userA, id)).toBeNull();
  });

  it("with the id of User A's entry gives User B nothing and changes nothing", async () => {
    const id = await writeEntry(userA, DAY);
    const saved = await row(id);
    expect(await saveJournalEntry(userB, id, 0, draft("Theirs"), DAY)).toEqual({ status: "missing" });
    expect(await row(id)).toEqual(saved);
    expect(await listJournalEntries(userB)).toEqual([]);
  });

  it("comes after the newest entry that isn't blank", async () => {
    const last = await writeEntry(userA, "2026-12-01");
    await blankEntry(userA, "2026-12-02");
    await writeEntry(userB, DAY);
    expect(await newJournalEntry(userA, randomUUID(), DAY)).toMatchObject({
      version: 0,
      entryNumber: null,
      older: { id: last, entryDate: "2026-12-01" },
      newer: null,
    });
  });
});
