import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  createNote,
  deleteNote,
  getNote,
  listBlankNotes,
  listNotes,
  saveNote,
} from "@/db/queries/notes";
import { notes } from "@/db/schema";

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
      await createNote(userA),
      await createNote(userA),
      await createNote(userA),
    ];
    await saveNote(userB, await createNote(userB), 1, draft("Theirs"));
    for (const id of [second, third, first]) await saveNote(userA, id, 1, draft("Text"));
    await saveNote(userA, first, 2, draft("Edited last"));

    const ids = (await listNotes(userA, 2)).map((note) => note.id);
    expect(ids[0]).toBe(first);
    expect(ids).toHaveLength(2);
    expect([second, third]).toContain(ids[1]);
  });

  it("leaves blank notes out, but not one whose text was deleted", async () => {
    const blank = await createNote(userA);
    const emptied = await createNote(userA);
    await saveNote(userA, emptied, 1, draft("Text"));
    await saveNote(userA, emptied, 2, draft(""));
    const theirs = await createNote(userB);

    expect((await listNotes(userA)).map(({ id }) => id)).toEqual([emptied]);
    expect(await listBlankNotes(userA)).toEqual([{ id: blank }]);
    expect(await listBlankNotes(userB)).toEqual([{ id: theirs }]);
    // For a full account.
    const all = (await listNotes(userA, undefined, true)).map(({ id }) => id);
    expect(all.toSorted()).toEqual([blank, emptied].toSorted());
  });

  // The page looks in the browser for text of each blank one, so none may be missing.
  it("finds blank notes however many there are", async () => {
    for (let i = 0; i < 25; i++) await createNote(userA);
    expect(await listBlankNotes(userA)).toHaveLength(25);
  });
});

describe("saving", () => {
  it("stores the text with its excerpt and word count, and moves the version on", async () => {
    const id = await createNote(userA);
    expect(await getNote(userA, id)).toEqual({ id, version: 1, draft: draft("") });

    const text = draft("Biology", "# Cells\n\nSmall **units** of life");
    expect(await saveNote(userA, id, 1, text)).toEqual({ status: "saved", version: 2 });

    expect(await getNote(userA, id)).toEqual({ id, version: 2, draft: text });
    expect(await row(id)).toMatchObject({ excerpt: "Cells Small units of life", wordCount: 5 });
  });

  it("returns the newer text instead of overwriting it", async () => {
    const id = await createNote(userA);
    await saveNote(userA, id, 1, draft("Laptop"));

    expect(await saveNote(userA, id, 1, draft("Phone"))).toEqual({
      status: "conflict",
      version: 2,
      draft: draft("Laptop"),
    });
    expect((await getNote(userA, id))?.draft).toEqual(draft("Laptop"));
  });

  it("accepts a repeated save whose first answer was lost", async () => {
    const id = await createNote(userA);
    await saveNote(userA, id, 1, draft("Same", "text"));

    expect(await saveNote(userA, id, 1, draft("Same", "text"))).toEqual({
      status: "saved",
      version: 2,
    });
  });

  it("lets exactly one of 8 saves from the same version win", async () => {
    const id = await createNote(userA);

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => saveNote(userA, id, 1, draft(`tab ${i}`))),
    );

    expect(results.filter((result) => result.status === "saved")).toHaveLength(1);
    expect(results.filter((result) => result.status === "conflict")).toHaveLength(7);
    expect((await getNote(userA, id))?.version).toBe(2);
  });

  it("reports a note that was deleted", async () => {
    const id = await createNote(userA);
    expect(await deleteNote(userA, id)).toBe(true);

    expect(await saveNote(userA, id, 1, draft("Late"))).toEqual({ status: "missing" });
  });
});

it("lists notes by last edit, without archived ones or bodies", async () => {
  const [first, second, archived] = [
    await createNote(userA),
    await createNote(userA),
    await createNote(userA),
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
  const id = await createNote(userA);
  await db.update(notes).set({ lastEditedAt: new Date(0) }).where(eq(notes.id, id));

  await saveNote(userA, id, 1, draft("Edited"));

  expect((await row(id)).lastEditedAt.getTime()).toBeGreaterThan(0);
});

describe("tenant isolation", () => {
  it("shows User B none of User A's notes", async () => {
    const id = await createNote(userA);
    await saveNote(userA, id, 1, draft("Private"));

    expect(await listNotes(userB)).toEqual([]);
    expect(await getNote(userB, id)).toBeNull();
  });

  it("lets User B change none of User A's notes, and gives away no text", async () => {
    const id = await createNote(userA);
    await saveNote(userA, id, 1, draft("Private", "secret"));
    const before = await row(id);

    expect(await saveNote(userB, id, 2, draft("Changed"))).toEqual({ status: "missing" });
    expect(await saveNote(userB, id, 1, draft("Changed"))).toEqual({ status: "missing" });
    expect(await deleteNote(userB, id)).toBe(false);

    expect(await row(id)).toEqual(before);
  });
});
