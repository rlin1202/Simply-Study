import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/notes/search/route";
import { db } from "@/db";
import { createNoteFolder } from "@/db/queries/note-folders";
import { MAX_FOUND, searchNotes, type NoteSearch } from "@/db/queries/note-search";
import { deleteNote, organizeNote, saveNote } from "@/db/queries/notes";
import { notes } from "@/db/schema";
import { MAX_QUERY_LENGTH, searchWords, splitAtWords } from "@/lib/notes/search";

import { blankNote } from "../blank-documents";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({ getUserId: async () => session.userId }));
// As it is, except where a test says otherwise.
vi.mock("@/db/queries/note-search", { spy: true });

const createUser = testUserFactory();
let userA: string;
let userB: string;
beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

async function write(title: string, bodyMd = "", userId = userA, folderId?: string) {
  const id = randomUUID();
  await saveNote(userId, id, 0, { title, bodyMd }, folderId);
  return id;
}
const search = async (query: string, userId = userA) => (await searchNotes(userId, query)) as NoteSearch;
const titles = async (query: string) => (await search(query)).notes.map(({ title }) => title).sort();
const excerptFor = async (query: string) => (await search(query)).notes[0].excerpt;

describe("searchNotes", () => {
  it("needs every word, in the title or the text, in any case and as part of a longer one", async () => {
    await write("Cells", "Mitochondria make ATP");
    await write("Mitochondria", "See the other page");
    await write("Essay", "About cells");
    expect(await titles("mitochondria")).toEqual(["Cells", "Mitochondria"]);
    expect(await titles("  CELLS   atp ")).toEqual(["Cells"]);
    expect(await titles("chondr")).toEqual(["Cells", "Mitochondria"]);
    expect(await titles("cells essay atp")).toEqual([]);
    // The end of the title and the start of the text aren't one word.
    expect(await titles("cellsmito")).toEqual([]);
  });

  it("takes signs that mean something to a database as they are", async () => {
    await write("Percent", "100% sure");
    await write("Underscore", "snake_case");
    await write("Backslash", String.raw`C:\temp`);
    await write("Quote", "it's");
    await write("Plain", "100 sure, snakeXcase, C:temp");
    expect(await titles("100%")).toEqual(["Percent"]);
    expect(await titles("%")).toEqual(["Percent"]);
    expect(await titles("snake_case")).toEqual(["Underscore"]);
    expect(await titles("_")).toEqual(["Underscore"]);
    expect(await titles("\\")).toEqual(["Backslash"]);
    expect(await titles(String.raw`c:\TEMP`)).toEqual(["Backslash"]);
    expect(await titles("IT'S")).toEqual(["Quote"]);
    expect(await titles("\0%")).toEqual(["Percent"]);
  });

  it("finds words in other scripts, and letters with an accent in both of their forms", async () => {
    await write("One sign", "ÜBUNG im Café");
    await write("Two signs", "Übung im Café".normalize("NFD"));
    await write("Japanese", "細胞のノート");
    await write("Greek", "ΚΥΤΤΑΡΟ");
    expect(await titles("übung")).toEqual(["One sign", "Two signs"]);
    expect(await titles("übung".normalize("NFD"))).toEqual(["One sign", "Two signs"]);
    expect(await titles("café im")).toEqual(["One sign", "Two signs"]);
    // Their letters from A to Z are looked for first, in any case too.
    expect(await titles("IM ÜBUNG")).toEqual(["One sign", "Two signs"]);
    expect(await titles("übung missing")).toEqual([]);
    expect(await titles("ubung")).toEqual([]);
    expect(await titles("öbung")).toEqual([]);
    // The only two signs that become a letter from A to Z in lower case.
    await write("Dotted I", "CAFÉ İSTANBUL");
    await write("Kelvin", "ÜBUNG bei 300\u212A");
    expect(await titles("café istanbul")).toEqual(["Dotted I"]);
    expect(await titles("übung 300k")).toEqual(["Kelvin"]);
    expect(await titles("istanbul")).toEqual(["Dotted I"]);
    expect(await titles("300K")).toEqual(["Kelvin"]);
    expect(await titles("細胞")).toEqual(["Japanese"]);
    expect(await titles("κυττ")).toEqual(["Greek"]);
  });

  it("covers every folder and the archive, and says where a note is", async () => {
    const biology = (await createNoteFolder(userA, "Biology"))!.id;
    const old = await write("Old cells", "", userA, biology);
    await organizeNote(userA, old, { isArchived: true });
    await write("New cells");
    const { notes: found } = await search("cells");
    expect(found.map(({ title, folderName, isArchived }) => [title, folderName, isArchived])).toEqual([
      ["New cells", null, false],
      ["Old cells", "Biology", true],
    ]);
  });

  it("leaves out notes of others, deleted ones and blank ones", async () => {
    // Enough of them to take every place in the list, if they were counted.
    await db.insert(notes).values(Array.from({ length: MAX_FOUND + 1 }, () => ({ userId: userB, title: "Cells" })));
    await deleteNote(userA, await write("Deleted cells"));
    await blankNote(userA);
    const mine = await write("My cells");
    await db.update(notes).set({ lastEditedAt: new Date(2020, 0, 1) }).where(eq(notes.id, mine));
    expect((await search("cells")).notes.map(({ id }) => id)).toEqual([mine]);
    expect(await search("")).toEqual({ notes: [], hasMore: false });
    expect(await search(" \n ")).toEqual({ notes: [], hasMore: false });
  });

  it("puts notes with the words in the title first, and then the last edited", async () => {
    for (const [index, [title, body]] of [["Lab", "cells"], ["Cells", ""], ["Essay", "cells"], ["On cells", ""]].entries()) {
      const id = await write(title, body);
      await db.update(notes).set({ lastEditedAt: new Date(2026, 0, index + 1) }).where(eq(notes.id, id));
    }
    expect((await search("cells")).notes.map(({ title }) => title)).toEqual(["On cells", "Cells", "Essay", "Lab"]);
  });

  it("shows the words around the first match instead of the whole text", async () => {
    const long = `${"Filler words here. ".repeat(200)}\n\nThe **mitochondria** make ATP. ${"More of it. ".repeat(200)}`;
    await write("Cells", long);
    const excerpt = await excerptFor("atp mitochondria");
    expect(excerpt).toMatch(/^….*The mitochondria make ATP\. More/);
    expect(excerpt).not.toMatch(/^…(iller|ller|ler|er|r|ords|rds|ds|s) /);
    expect(excerpt.length).toBeLessThan(200);
    expect(JSON.stringify(await search("atp")).length).toBeLessThan(600);

    // Near the start nothing is cut, and a match in the title only shows how the text begins.
    await write("Start", "First comes photosynthesis");
    expect(await excerptFor("photosynthesis")).toBe("First comes photosynthesis");
    await write("Ecology", "How it begins");
    expect(await excerptFor("ecology")).toBe("How it begins");
  });

  it(`gives the first ${MAX_FOUND} and says that there are more`, async () => {
    const many = (count: number) =>
      db.insert(notes).values(Array.from({ length: count }, (_, i) => ({ userId: userA, title: `Cells ${i}` })));
    await many(MAX_FOUND);
    expect(await search("cells")).toMatchObject({ notes: { length: MAX_FOUND }, hasMore: false });
    await many(1);
    expect(await search("cells")).toMatchObject({ notes: { length: MAX_FOUND }, hasMore: true });
  });

  it("gives up after a while, and the next search works", async () => {
    const bodyMd = "Words of a long note. ".repeat(9_000);
    await db.insert(notes).values(Array.from({ length: 20 }, () => ({ userId: userA, title: "Cells", bodyMd })));
    expect(await searchNotes(userA, "missing", 1)).toBe("too-slow");
    expect((await search("cells")).notes).toHaveLength(20);
  });
});

describe("GET /api/notes/search", () => {
  const get = (q: string) => GET(new Request(`http://localhost/api/notes/search?${new URLSearchParams({ q })}`));

  it("answers for the student of the session only", async () => {
    await write("My cells");
    await write("Their cells", "", userB);
    const response = await get("cells");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.json()).notes.map(({ title }: { title: string }) => title)).toEqual(["My cells"]);

    session.userId = userB;
    expect(JSON.stringify(await (await get("cells")).json())).not.toContain("My cells");
    session.userId = null;
    const signedOut = await get("cells");
    expect(signedOut.status).toBe(401);
    expect(await signedOut.text()).toBe("");
  });

  it("refuses more than the field takes", async () => {
    expect((await get("a".repeat(MAX_QUERY_LENGTH))).status).toBe(200);
    expect((await get("a".repeat(MAX_QUERY_LENGTH + 1))).status).toBe(400);
  });

  it("says so when a search takes too long", async () => {
    vi.mocked(searchNotes).mockResolvedValueOnce("too-slow");
    expect((await get("cells")).status).toBe(503);
  });
});

describe("searchWords", () => {
  it("gives each word once", () => {
    expect(searchWords("  cells and\tcells ")).toEqual(["cells", "and"]);
    expect(searchWords("   ")).toEqual([]);
  });
});

describe("splitAtWords", () => {
  const marked = (text: string, query: string) =>
    splitAtWords(text, searchWords(query)).map((part) => (part.isMatch ? `[${part.text}]` : part.text)).join("");

  it("marks every match as it is written, the longest word first", () => {
    expect(marked("Notes in a notebook", "note notebook")).toBe("[Note]s in a [notebook]");
    expect(marked("100% of a+b (c) [d] \\", "% a+b ( [d] \\")).toBe("100[%] of [a+b] [(]c) [[d]] [\\]");
    expect(marked("Nothing", "")).toBe("Nothing");
  });
});
