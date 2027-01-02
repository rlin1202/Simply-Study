import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { deleteJournalEntryAction } from "@/app/(app)/journal/actions";
import { restoreJournalEntryAction } from "@/app/(app)/journal/restore-action";
import { deleteNoteAction } from "@/app/(app)/notes/actions";
import { restoreNoteAction } from "@/app/(app)/notes/organize-actions";
import { db } from "@/db";
import { listFocusHistory } from "@/db/queries/focus-history";
import * as journal from "@/db/queries/journal";
import { createNoteFolder, listNoteFolders } from "@/db/queries/note-folders";
import * as notes from "@/db/queries/notes";
import { isFull, isNearlyFull } from "@/db/queries/storage";
import * as schema from "@/db/schema";
import { MAX_PER_USER } from "@/lib/storage-limits";

import { blankEntry, blankNote } from "../blank-documents";
import { collide } from "../db/race";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => session.userId,
  requireUserId: async () => {
    if (!session.userId) throw new Error("redirect to /login");
    return session.userId;
  },
}));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
  MAX_PER_USER.notes = 1_000;
  MAX_PER_USER["journal entries"] = 2_000;
});

const DAY = "2027-01-04";
const note = (title: string) => ({ title, bodyMd: "" });
const entry = (bodyMd: string) => ({ bodyMd, entryType: "freeform" as const, moodLevel: null });

/** Notes and journal entries have the same rules here. */
const KINDS = [
  {
    kind: "notes" as const,
    table: schema.notes,
    save: (userId: string, id: string, version: number, text: string) => notes.saveNote(userId, id, version, note(text)),
    get: notes.getNote,
    list: notes.listNotes,
    remove: deleteNoteAction,
    restore: restoreNoteAction,
    restoreQuery: notes.restoreNote,
  },
  {
    kind: "journal entries" as const,
    table: schema.journalEntries,
    save: (userId: string, id: string, version: number, text: string) =>
      journal.saveJournalEntry(userId, id, version, entry(text), DAY),
    get: journal.getJournalEntry,
    list: journal.listJournalEntries,
    remove: deleteJournalEntryAction,
    restore: restoreJournalEntryAction,
    restoreQuery: journal.restoreJournalEntry,
  },
];

describe.each(KINDS)("deleted $kind", ({ kind, table, save, get, list, remove, restore, restoreQuery }) => {
  const create = async (userId: string, text = "Text") => {
    const id = randomUUID();
    expect(await save(userId, id, 0, text)).toEqual({ status: "saved", version: 2 });
    return id;
  };
  const row = async (id: string) => (await db.select().from(table).where(eq(table.id, id)))[0];

  it("come back exactly as they were", async () => {
    const id = await create(userA);
    const before = await row(id);
    expect(await remove(id)).toBe(true);
    expect(await get(userA, id)).toBeNull();
    expect(await list(userA)).toEqual([]);
    // The answer to the first delete can get lost. The second one still has something to undo, and the
    // day until the row is removed doesn't start again.
    const since = (await row(id)).deletedAt;
    expect(await remove(id)).toBe(true);
    expect((await row(id)).deletedAt).toEqual(since);
    expect(await remove(randomUUID())).toBe(false);

    expect(await restore(id)).toBe("restored");
    expect({ ...(await row(id)), updatedAt: null }).toEqual({ ...before, updatedAt: null });
    // The answer to the first Undo can get lost, and the student presses it again.
    expect(await restore(id)).toBe("restored");
  });

  it("are not brought back by a save that arrives late", async () => {
    const id = await create(userA);
    await remove(id);
    for (const version of [0, 1, 2]) {
      expect(await save(userA, id, version, "Late")).toEqual({ status: "missing" });
    }
    expect(await list(userA)).toEqual([]);
    await restore(id);
    expect(await save(userA, id, 2, "After Undo")).toEqual({ status: "saved", version: 3 });
  });

  it("are not brought back by a save that waits for the delete", async () => {
    const id = await create(userA);
    const answer = await collide<unknown>(
      (tx) => tx.update(table).set({ deletedAt: new Date() }).where(eq(table.id, id)),
      () => save(userA, id, 2, "Late"),
    );
    expect(answer).toEqual({ status: "missing" });
  });

  it("can't be brought back once they are really gone, also at the same moment", async () => {
    const id = await create(userA);
    await remove(id);
    const answer = await collide(
      (tx) => tx.delete(table).where(eq(table.id, id)),
      () => restore(id),
    );
    expect(answer).toBe("gone");
  });

  it("can't be brought back by another student or a visitor", async () => {
    const id = await create(userA);
    await remove(id);
    session.userId = userB;
    expect(await restore(id)).toBe("gone");
    session.userId = null;
    expect(await restore(id)).toBe("signed-out");
    session.userId = userA;
    for (const wrong of ["not-an-id", null, randomUUID()]) expect(await restore(wrong)).toBe("gone");
    expect(await get(userA, id)).toBeNull();
    expect(await restoreQuery(userA, id)).toBe(true);
  });

  it("make room on a full account, and are removed only once their place is needed", async () => {
    const theirs = await create(userB);
    session.userId = userB;
    await remove(theirs);
    session.userId = userA;

    MAX_PER_USER[kind] = 2;
    const [first] = [await create(userA), await create(userA)];
    expect(await isFull(userA, kind)).toBe(true);
    expect(await isNearlyFull(userA, kind)).toBe(true);
    expect(await save(userA, randomUUID(), 0, "No room")).toEqual({ status: "full" });

    await remove(first);
    expect(await isFull(userA, kind)).toBe(false);
    expect(await isNearlyFull(userA, kind)).toBe(false);
    // Looking, and opening an empty page for a new one, still leave the way back.
    expect(await row(first)).toBeDefined();

    await create(userA);
    expect(await row(first)).toBeUndefined();
    expect(await restore(first)).toBe("gone");
    // No account ever has more rows than the limit, deleted ones included.
    expect(await db.$count(table, eq(table.userId, userA))).toBe(2);
    expect(await row(theirs)).toBeDefined();
  });
});

it.each(KINDS)("a first save that arrives after the delete takes nobody's place on a full account ($kind)", async ({ kind, table, save, remove, restore }) => {
  MAX_PER_USER[kind] = 2;
  const [id, other] = [randomUUID(), randomUUID()];
  for (const one of [id, other]) {
    await save(userA, one, 0, "Written first");
    await remove(one);
  }
  const rows = () => db.select().from(table).where(eq(table.userId, userA)).orderBy(table.id);
  const before = await rows();
  expect(await save(userA, id, 0, "Late")).toEqual({ status: "missing" });
  expect(await rows()).toEqual(before);
  expect(await restore(id)).toBe("restored");
  // The other one wasn't removed for a save that was refused.
  expect(await restore(other)).toBe("restored");
});

it("a deleted entry keeps its number, and the next one gets another", async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  for (const id of ids.slice(0, 2)) await journal.saveJournalEntry(userA, id, 0, entry("Text"), DAY);
  await journal.deleteJournalEntry(userA, ids[1]);
  await journal.saveJournalEntry(userA, ids[2], 0, entry("Text"), DAY);
  await journal.restoreJournalEntry(userA, ids[1]);
  expect((await journal.listJournalEntries(userA)).map(({ entryNumber }) => entryNumber)).toEqual([3, 2, 1]);
});

describe("no query shows a deleted one", () => {
  /** What each query returns for an account where everything was deleted. A new query needs a line here. */
  const READS: Record<string, { run: (ids: { note: string; blank: string; entry: string; folder: string; session: string }) => Promise<unknown>; empty: unknown }> = {
    listNotes: { run: () => notes.listNotes(userA, undefined, true), empty: [] },
    listNotesIn: {
      run: async ({ folder }) => [
        await notes.listNotesIn(userA, { kind: "all" }, true),
        await notes.listNotesIn(userA, { kind: "archived" }, true),
        await notes.listNotesIn(userA, { kind: "folder", folderId: folder }, true),
      ],
      empty: [[], [], []],
    },
    getNotePlace: { run: ({ note }) => notes.getNotePlace(userA, note), empty: null },
    organizeNote: { run: ({ note }) => notes.organizeNote(userA, note, { isArchived: false }), empty: "not-found" },
    getNote: { run: ({ note }) => notes.getNote(userA, note), empty: null },
    listBlankNotes: { run: () => notes.listBlankNotes(userA), empty: [] },
    listNoteFolders: {
      run: async () => (await listNoteFolders(userA)).map(({ noteCount }) => noteCount),
      empty: [0],
    },
    listJournalEntries: { run: () => journal.listJournalEntries(userA, undefined, true), empty: [] },
    getJournalEntry: { run: ({ entry }) => journal.getJournalEntry(userA, entry), empty: null },
    newJournalEntry: { run: async () => (await journal.newJournalEntry(userA, randomUUID(), DAY)).older, empty: null },
    findEntryAbout: { run: ({ session }) => journal.findEntryAbout(userA, session), empty: null },
    listFocusHistory: {
      run: async () =>
        (await listFocusHistory(userA, { from: DAY, to: DAY }, "UTC")).sessions.map(({ entryId }) => entryId),
      empty: [null],
    },
    listBlankEntries: { run: () => journal.listBlankEntries(userA), empty: [] },
  };
  /** Queries of other files that also read notes or entries. */
  const ELSEWHERE = ["listNoteFolders", "listFocusHistory"];
  /** These are tested above. */
  const WRITES = ["saveNote", "deleteNote", "restoreNote", "createJournalEntry", "saveJournalEntry", "deleteJournalEntry", "restoreJournalEntry"];

  it.each(Object.entries(READS))("%s", async (_, { run, empty }) => {
    const folder = (await createNoteFolder(userA, "Biology"))!.id;
    const [{ id: session }] = await db
      .insert(schema.focusSessions)
      .values({
        userId: userA, mode: "pomodoro", status: "completed",
        startedAt: new Date(`${DAY}T10:00:00Z`), endedAt: new Date(`${DAY}T11:00:00Z`),
      })
      .returning({ id: schema.focusSessions.id });
    const ids = { note: randomUUID(), entry: randomUUID(), blank: await blankNote(userA), folder, session };
    await notes.saveNote(userA, ids.note, 0, note("Cells"), folder);
    await journal.saveJournalEntry(userA, ids.entry, 0, entry("Text"), DAY, session);
    const blankOne = await blankEntry(userA, DAY);
    // Before the delete it has something to show, or this would prove nothing.
    expect(await run(ids)).not.toEqual(empty);

    for (const id of [ids.note, ids.blank]) await notes.deleteNote(userA, id);
    for (const id of [ids.entry, blankOne]) await journal.deleteJournalEntry(userA, id);
    expect(await run(ids)).toEqual(empty);
  });

  it("covers every query of both", () => {
    const names = ["notes", "journal"].flatMap((file) =>
      [...readFileSync(`db/queries/${file}.ts`, "utf8").matchAll(/^export async function (\w+)/gm)].map(([, name]) => name),
    );
    expect(names.sort()).toEqual([...Object.keys(READS).filter((name) => !ELSEWHERE.includes(name)), ...WRITES].sort());
  });

  it("an entry leads past a deleted one to the next", async () => {
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of ids) await journal.saveJournalEntry(userA, id, 0, entry("Text"), DAY);
    await journal.deleteJournalEntry(userA, ids[1]);
    expect((await journal.getJournalEntry(userA, ids[0]))!.newer).toMatchObject({ id: ids[2] });
    expect((await journal.getJournalEntry(userA, ids[2]))!.older).toMatchObject({ id: ids[0] });
  });
});
