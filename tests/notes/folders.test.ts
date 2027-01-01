import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createNoteAction } from "@/app/(app)/notes/actions";
import {
  createFolderAction,
  deleteFolderAction,
  organizeNoteAction,
  renameFolderAction,
} from "@/app/(app)/notes/organize-actions";
import { PUT } from "@/app/api/notes/[noteId]/route";
import { db } from "@/db";
import { createNoteFolder, listNoteFolders } from "@/db/queries/note-folders";
import { getNote, getNotePlace, listBlankNotes, listNotes, listNotesIn, organizeNote, saveNote } from "@/db/queries/notes";
import { noteFolders, notes } from "@/db/schema";

import { blankNote } from "../blank-documents";
import { collide } from "../db/race";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => session.userId,
  requireUserId: async () => session.userId,
}));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

async function newNote(userId: string, title: string, folderId?: string) {
  const id = randomUUID();
  await saveNote(userId, id, 0, { title, bodyMd: "" }, folderId);
  return id;
}
const newFolder = async (userId: string, name: string) => (await createNoteFolder(userId, name))!.id;
const titlesIn = async (userId: string, view: Parameters<typeof listNotesIn>[1]) =>
  (await listNotesIn(userId, view)).map(({ title }) => title);
const LOOSE = { folderId: null, isPinned: false, isArchived: false };

describe("the views", () => {
  it("show pinned notes first, one folder, or the archive", async () => {
    const biology = await newFolder(userA, "Biology");
    const [cells, essay, , packing] = [
      await newNote(userA, "Cells", biology),
      await newNote(userA, "Essay"),
      await newNote(userA, "Lab", biology),
      await newNote(userA, "Packing", biology),
    ];
    await newNote(userB, "Theirs");
    for (const [index, id] of [essay, cells].entries()) {
      await organizeNote(userA, id, { isPinned: true });
      // Two pins in one millisecond would have no order.
      await db.update(notes).set({ pinnedAt: new Date(1_000 * index) }).where(eq(notes.id, id));
    }
    await organizeNote(userA, packing, { isPinned: true });
    await organizeNote(userA, packing, { isArchived: true });

    expect(await titlesIn(userA, { kind: "all" })).toEqual(["Cells", "Essay", "Lab"]);
    expect(await titlesIn(userA, { kind: "folder", folderId: biology })).toEqual(["Cells", "Lab"]);
    expect(await titlesIn(userA, { kind: "archived" })).toEqual(["Packing"]);
    expect(await listNotesIn(userB, { kind: "folder", folderId: biology })).toEqual([]);
    // Home has room for the last ones only, and there a pin doesn't count.
    expect((await listNotes(userA)).map(({ title }) => title)).toEqual(["Lab", "Essay", "Cells"]);

    const [card] = await listNotesIn(userA, { kind: "archived" });
    expect(card).toMatchObject({ folderId: biology, isPinned: true, isArchived: true });
  });

  it("leave blank notes out until the account is nearly full", async () => {
    await blankNote(userA);
    expect(await listNotesIn(userA, { kind: "all" })).toEqual([]);
    expect(await listNotesIn(userA, { kind: "all" }, true)).toHaveLength(1);
    expect(await listBlankNotes(userA)).toHaveLength(1);
  });

  it("list the folders by name, with how many notes are in each", async () => {
    const [history, biology] = [await newFolder(userA, "history"), await newFolder(userA, "Biology")];
    await newFolder(userB, "Biology");
    await newNote(userA, "Cells", biology);
    await organizeNote(userA, await newNote(userA, "Old", biology), { isArchived: true });
    expect(await listNoteFolders(userA)).toEqual([
      { id: biology, name: "Biology", noteCount: 2 },
      { id: history, name: "history", noteCount: 0 },
    ]);
  });
});

describe("moving, pinning and archiving", () => {
  it("leaves the text, its version and the time of its last edit alone, so an open editor goes on saving", async () => {
    const biology = await newFolder(userA, "Biology");
    const id = await newNote(userA, "Cells");
    const row = async () => (await db.select().from(notes).where(eq(notes.id, id)))[0];
    const before = await row();

    for (const change of [{ folderId: biology }, { isPinned: true }, { isArchived: true }]) {
      expect(await organizeNoteAction(id, change)).toMatchObject({ ok: true });
    }
    const { folderId, pinnedAt, archivedAt, updatedAt, ...rest } = await row();
    expect({ folderId, pinnedAt, archivedAt, updatedAt }).toEqual({
      folderId: biology,
      pinnedAt: expect.any(Date),
      archivedAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(before).toMatchObject(rest);
    expect(await saveNote(userA, id, 2, { title: "Cells", bodyMd: "More" })).toEqual({ status: "saved", version: 3 });
  });

  it("changes only what was asked, so an old tab can't undo another", async () => {
    const biology = await newFolder(userA, "Biology");
    const id = await newNote(userA, "Cells", biology);
    await organizeNoteAction(id, { isPinned: true });
    await organizeNoteAction(id, { isArchived: true });
    await organizeNoteAction(id, { isArchived: false });
    await organizeNoteAction(id, {});
    expect(await getNotePlace(userA, id)).toEqual({ folderId: biology, isPinned: true, isArchived: false });
  });

  it("says so when the folder is deleted at the same moment", async () => {
    const biology = await newFolder(userA, "Biology");
    const id = await newNote(userA, "Cells");
    const result = await collide(
      (tx) => tx.delete(noteFolders).where(eq(noteFolders.id, biology)),
      () => organizeNoteAction(id, { folderId: biology }),
    );
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("This folder is no longer there") });
    expect(await getNotePlace(userA, id)).toEqual(LOOSE);
  });
});

describe("a new note in a folder", () => {
  const firstSave = async (id: string, folder: unknown) =>
    (
      await PUT(
        new Request("http://localhost/api/notes", {
          method: "PUT",
          body: JSON.stringify({ baseVersion: 0, owner: session.userId, folder, draft: { title: "Cells", bodyMd: "" } }),
        }),
        { params: Promise.resolve({ noteId: id }) },
      )
    ).json();

  it("opens with the folder in its address, and is put there by its first save", async () => {
    const biology = await newFolder(userA, "Biology");
    const { digest } = await createNoteAction(biology).catch((error) => error);
    const [, id, folder] = /;\/notes\/([0-9a-f-]{36})\?new&folder=([0-9a-f-]{36});/.exec(digest)!;
    expect(await firstSave(id, folder)).toEqual({ status: "saved", version: 2 });
    expect(await getNotePlace(userA, id)).toEqual({ ...LOOSE, folderId: biology });

    for (const other of ["all", null, { id: biology }]) {
      expect((await createNoteAction(other).catch((error) => error)).digest).toMatch(/\?new;/);
    }
  });

  it("stays there when it is saved again, and another folder in a later save moves nothing", async () => {
    const [biology, history] = [await newFolder(userA, "Biology"), await newFolder(userA, "History")];
    const id = await newNote(userA, "Cells", biology);
    await saveNote(userA, id, 2, { title: "Cells", bodyMd: "More" }, history);
    await saveNote(userA, id, 0, { title: "Cells", bodyMd: "More" }, history);
    expect(await getNotePlace(userA, id)).toEqual({ ...LOOSE, folderId: biology });
  });

  it("is saved without a folder if that is gone, not an id, or another student's", async () => {
    const theirs = await newFolder(userB, "Theirs");
    for (const folder of [randomUUID(), "Biology", 5, theirs]) {
      const id = randomUUID();
      expect(await firstSave(id, folder)).toEqual({ status: "saved", version: 2 });
      expect(await getNotePlace(userA, id)).toEqual(LOOSE);
    }
  });

  it("is saved if the folder is deleted at the same moment", async () => {
    const biology = await newFolder(userA, "Biology");
    const id = randomUUID();
    const answer = await collide(
      (tx) => tx.delete(noteFolders).where(eq(noteFolders.id, biology)),
      () => firstSave(id, biology),
    );
    expect(answer).toEqual({ status: "saved", version: 2 });
    expect(await getNotePlace(userA, id)).toEqual(LOOSE);
  });
});

describe("folders", () => {
  it("are created, renamed and deleted, and their notes stay", async () => {
    const created = await createFolderAction("  Biology ");
    expect(created).toEqual({ ok: true, data: { id: expect.any(String), name: "Biology" } });
    const folderId = created.ok ? created.data.id : "";
    const id = await newNote(userA, "Cells", folderId);

    expect(await renameFolderAction(folderId, "Botany")).toMatchObject({ ok: true });
    expect(await listNoteFolders(userA)).toEqual([{ id: folderId, name: "Botany", noteCount: 1 }]);

    expect(await deleteFolderAction(folderId)).toMatchObject({ ok: true });
    expect(await listNoteFolders(userA)).toEqual([]);
    expect((await getNote(userA, id))?.draft.title).toBe("Cells");
    expect(await getNotePlace(userA, id)).toEqual(LOOSE);

    // From another tab that still shows it.
    expect(await deleteFolderAction(folderId)).toMatchObject({ ok: true });
    expect(await renameFolderAction(folderId, "Zoology")).toMatchObject({ ok: false });
    expect(await organizeNoteAction(id, { folderId })).toMatchObject({ ok: false });
  });

  it("have different names, also in another letter case or with another kind of é", async () => {
    const other = await newFolder(userA, "Math");
    expect(await createFolderAction("Re\u0301sume\u0301s")).toMatchObject({ ok: true });
    const taken = { ok: false, error: "You already have a folder with this name." };
    expect(await createFolderAction("R\u00e9sum\u00e9s")).toEqual(taken);
    expect(await createFolderAction("math")).toEqual(taken);
    expect(await renameFolderAction(other, "R\u00c9SUM\u00c9S")).toEqual(taken);
    expect(await renameFolderAction(other, "MATH")).toMatchObject({ ok: true });
    session.userId = userB;
    expect(await createFolderAction("Math")).toMatchObject({ ok: true });
  });

  it.each([["an empty name", " "], ["a long name", "x".repeat(41)], ["a NUL character", "a\0b"], ["nothing", null]])(
    "refuse %s",
    async (_, name) => {
      const id = await newFolder(userA, "Math");
      expect(await createFolderAction(name)).toMatchObject({ ok: false });
      expect(await renameFolderAction(id, name)).toMatchObject({ ok: false });
      expect(await listNoteFolders(userA)).toEqual([{ id, name: "Math", noteCount: 0 }]);
    },
  );
});

describe("another student", () => {
  it("can't change User A's folders and notes, or use them", async () => {
    const folder = await newFolder(userA, "Biology");
    const id = await newNote(userA, "Cells", folder);
    const own = await newNote(userB, "Mine");
    session.userId = userB;

    expect(await renameFolderAction(folder, "Changed")).toMatchObject({ ok: false });
    await deleteFolderAction(folder);
    expect(await organizeNoteAction(id, { isArchived: true })).toMatchObject({ ok: false });
    expect(await organizeNoteAction(own, { folderId: folder })).toMatchObject({ ok: false });

    expect(await listNoteFolders(userA)).toEqual([{ id: folder, name: "Biology", noteCount: 1 }]);
    expect(await getNotePlace(userA, id)).toEqual({ ...LOOSE, folderId: folder });
    expect(await getNotePlace(userB, id)).toBeNull();
    expect(await getNotePlace(userB, own)).toEqual(LOOSE);
    expect(await listNoteFolders(userB)).toEqual([]);
  });

  it("gets a message and nothing else when signed out, so nothing typed is lost", async () => {
    const folder = await newFolder(userA, "Biology");
    const id = await newNote(userA, "Cells", folder);
    session.userId = null;
    for (const result of [
      await createFolderAction("New"),
      await renameFolderAction(folder, "Changed"),
      await deleteFolderAction(folder),
      await organizeNoteAction(id, { folderId: null }),
    ]) {
      expect(result).toEqual({ ok: false, error: expect.stringContaining("You're signed out") });
    }
    expect(await listNoteFolders(userA)).toEqual([{ id: folder, name: "Biology", noteCount: 1 }]);
  });
});

it.each([
  ["not-an-id", { isPinned: true }],
  [null, { isPinned: true }],
  [randomUUID(), { isPinned: true }],
  [randomUUID(), { isPinned: "yes" }],
  [randomUUID(), { folderId: "Biology" }],
])("refuses to change note %s with %o", async (noteId, change) => {
  expect(await organizeNoteAction(noteId, change)).toMatchObject({ ok: false });
});
