import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import { removeOldDeleted } from "@/db/queries/deleted";
import {
  deleteNote,
  getNote,
  listBlankNotes,
  listNotes,
  saveNote,
} from "@/db/queries/notes";
import { notes } from "@/db/schema";

import { blankNote } from "../blank-documents";
import { testUserFactory } from "../users";

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
});

const draft = (title: string, bodyMd = "") => ({ title, bodyMd });
const row = async (id: string) => (await db.select().from(notes).where(eq(notes.id, id)))[0];

describe("listing", () => {
  it("returns only the user's last edited notes when limited", async () => {
    const [first, second, third] = [
      await blankNote(userA),
      await blankNote(userA),
      await blankNote(userA),
    ];
    await saveNote(userB, await blankNote(userB), 1, draft("Theirs"));
    for (const id of [second, third, first]) await saveNote(userA, id, 1, draft("Text"));
    await saveNote(userA, first, 2, draft("Edited last"));

    const ids = (await listNotes(userA, 2)).map((note) => note.id);
    expect(ids[0]).toBe(first);
    expect(ids).toHaveLength(2);
    expect([second, third]).toContain(ids[1]);
  });

  it("leaves blank notes out, but not one whose text was deleted", async () => {
    const blank = await blankNote(userA);
    const emptied = await blankNote(userA);
    await saveNote(userA, emptied, 1, draft("Text"));
    await saveNote(userA, emptied, 2, draft(""));
    const theirs = await blankNote(userB);

    expect((await listNotes(userA)).map(({ id }) => id)).toEqual([emptied]);
    expect(await listBlankNotes(userA)).toEqual([{ id: blank }]);
    expect(await listBlankNotes(userB)).toEqual([{ id: theirs }]);
    // For a full account.
    const all = (await listNotes(userA, undefined, true)).map(({ id }) => id);
    expect(all.toSorted()).toEqual([blank, emptied].toSorted());
  });

  // The page looks in the browser for text of each blank one, so none may be missing.
  it("finds blank notes however many there are", async () => {
    for (let i = 0; i < 25; i++) await blankNote(userA);
    expect(await listBlankNotes(userA)).toHaveLength(25);
  });
});

describe("saving", () => {
  it("stores the text with its excerpt and word count, and moves the version on", async () => {
    const id = await blankNote(userA);
    expect(await getNote(userA, id)).toEqual({ id, owner: userA, version: 1, draft: draft("") });

    const text = draft("Biology", "# Cells\n\nSmall **units** of life");
    expect(await saveNote(userA, id, 1, text)).toEqual({ status: "saved", version: 2 });

    expect(await getNote(userA, id)).toEqual({ id, owner: userA, version: 2, draft: text });
    expect(await row(id)).toMatchObject({ excerpt: "Cells Small units of life", wordCount: 5 });
  });

  it("returns the newer text instead of overwriting it", async () => {
    const id = await blankNote(userA);
    await saveNote(userA, id, 1, draft("Laptop"));

    expect(await saveNote(userA, id, 1, draft("Phone"))).toEqual({
      status: "conflict",
      version: 2,
      draft: draft("Laptop"),
    });
    expect((await getNote(userA, id))?.draft).toEqual(draft("Laptop"));
  });

  it("accepts a repeated save whose first answer was lost", async () => {
    const id = await blankNote(userA);
    await saveNote(userA, id, 1, draft("Same", "text"));

    expect(await saveNote(userA, id, 1, draft("Same", "text"))).toEqual({
      status: "saved",
      version: 2,
    });
  });

  it("lets exactly one of 8 saves from the same version win", async () => {
    const id = await blankNote(userA);

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => saveNote(userA, id, 1, draft(`tab ${i}`))),
    );

    expect(results.filter((result) => result.status === "saved")).toHaveLength(1);
    expect(results.filter((result) => result.status === "conflict")).toHaveLength(7);
    expect((await getNote(userA, id))?.version).toBe(2);
  });

  it("reports a note that was deleted", async () => {
    const id = await blankNote(userA);
    expect(await deleteNote(userA, id)).toBe(true);

    expect(await saveNote(userA, id, 1, draft("Late"))).toEqual({ status: "missing" });
  });
});

it("lists notes by last edit, without archived ones or bodies", async () => {
  const [first, second, archived] = [
    await blankNote(userA),
    await blankNote(userA),
    await blankNote(userA),
  ];
  await saveNote(userA, second, 1, draft("Second", "b"));
  await saveNote(userA, first, 1, draft("First", "a"));
  await db.update(notes).set({ archivedAt: new Date() }).where(eq(notes.id, archived));
  // Two saves can fall in the same millisecond, so the order needs times that differ.
  const editedAt = (id: string, time: string) =>
    db.update(notes).set({ lastEditedAt: new Date(time) }).where(eq(notes.id, id));
  await editedAt(second, "2027-01-01T10:00:00Z");
  await editedAt(first, "2027-01-01T11:00:00Z");

  const list = await listNotes(userA);

  expect(list.map((note) => note.title)).toEqual(["First", "Second"]);
  expect(list[0]).not.toHaveProperty("bodyMd");
});

it("records the time of an edit, which moves the note up the list", async () => {
  const id = await blankNote(userA);
  await db.update(notes).set({ lastEditedAt: new Date(0) }).where(eq(notes.id, id));

  await saveNote(userA, id, 1, draft("Edited"));

  expect((await row(id)).lastEditedAt.getTime()).toBeGreaterThan(0);
});

describe("tenant isolation", () => {
  it("shows User B none of User A's notes", async () => {
    const id = await blankNote(userA);
    await saveNote(userA, id, 1, draft("Private"));

    expect(await listNotes(userB)).toEqual([]);
    expect(await getNote(userB, id)).toBeNull();
  });

  it("lets User B change none of User A's notes, and gives away no text", async () => {
    const id = await blankNote(userA);
    await saveNote(userA, id, 1, draft("Private", "secret"));
    const before = await row(id);

    expect(await saveNote(userB, id, 2, draft("Changed"))).toEqual({ status: "missing" });
    expect(await saveNote(userB, id, 1, draft("Changed"))).toEqual({ status: "missing" });
    expect(await deleteNote(userB, id)).toBe(false);

    expect(await row(id)).toEqual(before);
  });
});

describe("the first save", () => {
  const before = { title: "Mine", bodyMd: "Some text" };

  it("creates the note, which is listed at once and not blank", async () => {
    const id = randomUUID();
    expect(await saveNote(userA, id, 0, before)).toEqual({ status: "saved", version: 2 });
    expect(await getNote(userA, id)).toEqual({ id, owner: userA, version: 2, draft: before });
    expect(await listNotes(userA)).toMatchObject([{ id, title: "Mine", excerpt: "Some text" }]);
    expect((await row(id)).wordCount).toBe(2);
    expect(await listBlankNotes(userA)).toEqual([]);
  });

  it("creates one note from 8 tries at once, and tells other text apart", async () => {
    const id = randomUUID();
    const same = await Promise.all(Array.from({ length: 8 }, () => saveNote(userA, id, 0, before)));
    expect(same).toEqual(same.map(() => ({ status: "saved", version: 2 })));
    expect(await saveNote(userA, id, 0, draft("Other tab"))).toEqual({ status: "conflict", version: 2, draft: before });
    expect(await listNotes(userA)).toHaveLength(1);
  });

  it("is the only one that creates, so a deleted note doesn't come back", async () => {
    const id = randomUUID();
    await saveNote(userA, id, 0, before);
    await deleteNote(userA, id);
    expect(await saveNote(userA, id, 2, draft("Late"))).toEqual({ status: "missing" });
    expect(await getNote(userA, id)).toBeNull();
  });

  // A copy of the tab never heard of the first save. While Undo is possible it is told that the note
  // was deleted, and can copy its text. After that, its text is saved nowhere else, so it is taken.
  it("keeps new text from a copy of the tab once the note is really gone", async () => {
    const id = randomUUID();
    await saveNote(userA, id, 0, before);
    await deleteNote(userA, id);
    expect(await saveNote(userA, id, 0, draft("Typed in the copy"))).toEqual({ status: "missing" });
    expect(await getNote(userA, id)).toBeNull();
    await removeOldDeleted(userA, "notes", new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(await saveNote(userA, id, 0, draft("Typed in the copy"))).toEqual({ status: "saved", version: 2 });
    expect((await getNote(userA, id))?.draft).toEqual(draft("Typed in the copy"));
  });

  it("with the id of User A's note gives User B nothing and changes nothing", async () => {
    const id = randomUUID();
    await saveNote(userA, id, 0, before);
    const saved = await row(id);
    expect(await saveNote(userB, id, 0, draft("Theirs"))).toEqual({ status: "missing" });
    expect(await row(id)).toEqual(saved);
    expect(await listNotes(userB)).toEqual([]);
  });
});
