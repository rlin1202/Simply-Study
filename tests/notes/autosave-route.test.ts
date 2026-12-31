import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createNoteAction, deleteNoteAction } from "@/app/(app)/notes/actions";
import { GET, PUT } from "@/app/api/notes/[noteId]/route";
import { db } from "@/db";
import { getNote, listBlankNotes } from "@/db/queries/notes";
import { notes } from "@/db/schema";
import { MAX_TITLE_LENGTH, noteBackupSchema, noteDraftSchema } from "@/lib/notes/draft";
import { MAX_BODY_LENGTH } from "@/lib/text/schema";

import { blankNote } from "../blank-documents";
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

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

const put = (noteId: string, body: unknown) =>
  PUT(
    new Request("http://localhost/api/notes", {
      method: "PUT",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ noteId }) },
  );

const save = (title: string, baseVersion = 1) => ({ baseVersion, draft: { title, bodyMd: "" } });

const get = (noteId: string) =>
  GET(new Request("http://localhost/api/notes"), { params: Promise.resolve({ noteId }) });

describe("GET /api/notes/[noteId]", () => {
  it("gives the note and its version to its owner only", async () => {
    const id = await blankNote(userA);
    await put(id, save("Private"));
    const mine = await get(id);
    expect(mine.headers.get("cache-control")).toBe("private, no-store");
    expect(await mine.json()).toEqual({ id, owner: userA, version: 2, draft: { title: "Private", bodyMd: "" } });

    session.userId = userB;
    const theirs = await get(id);
    expect(theirs.status).toBe(404);
    expect(await theirs.text()).toBe("");
    session.userId = null;
    expect((await get(id)).status).toBe(401);
  });

  it("answers 404 for an id that is not an id", async () => {
    expect((await get("1 OR 1=1")).status).toBe(404);
  });
});

describe("PUT /api/notes/[noteId]", () => {
  it("saves, and answers a conflict with the newer text", async () => {
    const id = await blankNote(userA);

    expect(await (await put(id, save("First"))).json()).toEqual({ status: "saved", version: 2 });

    const late = await put(id, save("Second"));
    expect(late.status).toBe(200);
    expect(await late.json()).toEqual({
      status: "conflict",
      version: 2,
      draft: { title: "First", bodyMd: "" },
    });
  });

  it("does not let User B change or see User A's note, whatever the body claims", async () => {
    const id = await blankNote(userA);
    await put(id, save("Private"));
    const before = await getNote(userA, id);

    session.userId = userB;
    for (const version of [1, 2]) {
      const answer = await put(id, { ...save("Changed", version), userId: userA });
      expect(await answer.json()).toEqual({ status: "missing" });
    }
    expect(await getNote(userA, id)).toEqual(before);
  });

  it("answers 401 without a session", async () => {
    const id = await blankNote(userA);
    session.userId = null;

    expect((await put(id, save("Changed"))).status).toBe(401);
    expect((await getNote(userA, id))?.version).toBe(1);
  });

  it.each([
    ["broken JSON", "{"],
    ["no draft", { baseVersion: 1 }],
    ["a version that is not a number", { ...save("x"), baseVersion: "1" }],
    ["a version beyond the column's range", save("x", 2 ** 31)],
    ["a title that is too long", save("x".repeat(MAX_TITLE_LENGTH + 1))],
    ["a text that is too long", { baseVersion: 1, draft: { title: "", bodyMd: "x".repeat(MAX_BODY_LENGTH + 1) } }],
  ])("answers 400 for %s", async (_, body) => {
    const id = await blankNote(userA);
    expect((await put(id, body)).status).toBe(400);
    expect((await getNote(userA, id))?.version).toBe(1);
  });

  it("answers 400 for an id that is not an id", async () => {
    expect((await put("1; DROP TABLE notes", save("x"))).status).toBe(400);
  });

  it("drops the NUL character, which Postgres cannot store", async () => {
    const id = await blankNote(userA);
    await put(id, save("a\0b"));
    expect((await getNote(userA, id))?.draft.title).toBe("ab");
  });
});

it("restores a backup that is too long to save, so it can be shortened", () => {
  const draft = { title: "", bodyMd: "x".repeat(MAX_BODY_LENGTH + 1) };
  expect(noteDraftSchema.safeParse(draft).success).toBe(false);
  expect(noteBackupSchema.parse(draft)).toEqual(draft);
});

describe("a new note", () => {
  const empty = { title: "", bodyMd: "" };
  const getNew = (id: string) =>
    GET(new Request("http://localhost/api/notes?new"), { params: Promise.resolve({ noteId: id }) });

  it("opens empty, is created by the first save, and opens with its text from then on", async () => {
    const id = randomUUID();
    expect((await get(id)).status).toBe(404);
    expect(await (await getNew(id)).json()).toEqual({ id, owner: userA, version: 0, draft: empty });
    expect(await getNote(userA, id)).toBeNull();

    expect(await (await put(id, { ...save("Mine", 0), owner: userA })).json()).toEqual({ status: "saved", version: 2 });
    expect(await (await getNew(id)).json()).toMatchObject({ version: 2, draft: { title: "Mine" } });
  });

  it("shows User B nothing of User A's note with the same id", async () => {
    const id = randomUUID();
    await put(id, { ...save("Private", 0), owner: userA });
    session.userId = userB;
    expect(await (await getNew(id)).json()).toEqual({ id, owner: userB, version: 0, draft: empty });
    expect(await (await put(id, { ...save("Changed", 0), owner: userB, userId: userA })).json()).toEqual({ status: "missing" });
    expect((await getNote(userA, id))?.draft.title).toBe("Private");
    expect(await getNote(userB, id)).toBeNull();
  });

  it("isn't created for User B from a tab that User A left open", async () => {
    const id = randomUUID();
    session.userId = userB;
    expect((await put(id, { ...save("Private", 0), owner: userA })).status).toBe(401);
    // Nor without saying whose it is.
    expect((await put(id, save("Private", 0))).status).toBe(400);
    expect(await db.$count(notes, eq(notes.id, id))).toBe(0);
  });
});

describe("Server Actions", () => {
  it("opens a page for a new note, but creates nothing before its first save", async () => {
    const { digest } = await createNoteAction().catch((error) => error);
    expect(digest).toMatch(/;\/notes\/[0-9a-f-]{36}\?new;/);
    expect(await db.$count(notes, eq(notes.userId, userA))).toBe(0);

    // A note from another "New note", or two tabs would write over each other's text.
    expect((await createNoteAction().catch((error) => error)).digest).not.toBe(digest);
  });

  it("deletes own notes only", async () => {
    const id = await blankNote(userA);

    session.userId = userB;
    await deleteNoteAction(id);
    expect(await getNote(userA, id)).not.toBeNull();

    session.userId = userA;
    await deleteNoteAction("not-an-id");
    await deleteNoteAction(id);
    expect(await getNote(userA, id)).toBeNull();
  });

  it("does nothing for a signed-out visitor", async () => {
    const id = await blankNote(userA);
    session.userId = null;

    await expect(createNoteAction()).rejects.toThrow("/login");
    await expect(deleteNoteAction(id)).rejects.toThrow("/login");
    expect(await listBlankNotes(userA)).toEqual([{ id }]);
  });
});
