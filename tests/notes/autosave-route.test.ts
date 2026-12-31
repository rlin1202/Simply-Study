import { beforeEach, describe, expect, it, vi } from "vitest";

import { createNoteAction, deleteNoteAction } from "@/app/(app)/notes/actions";
import { GET, PUT } from "@/app/api/notes/[noteId]/route";
import { createNote, getNote, listBlankNotes } from "@/db/queries/notes";
import { MAX_TITLE_LENGTH, noteBackupSchema, noteDraftSchema } from "@/lib/notes/draft";
import { MAX_BODY_LENGTH } from "@/lib/text/schema";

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
    const id = await createNote(userA);
    await put(id, save("Private"));
    const mine = await get(id);
    expect(mine.headers.get("cache-control")).toBe("private, no-store");
    expect(await mine.json()).toEqual({ id, version: 2, draft: { title: "Private", bodyMd: "" } });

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
    const id = await createNote(userA);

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
    const id = await createNote(userA);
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
    const id = await createNote(userA);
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
    const id = await createNote(userA);
    expect((await put(id, body)).status).toBe(400);
    expect((await getNote(userA, id))?.version).toBe(1);
  });

  it("answers 400 for an id that is not an id", async () => {
    expect((await put("1; DROP TABLE notes", save("x"))).status).toBe(400);
  });

  it("drops the NUL character, which Postgres cannot store", async () => {
    const id = await createNote(userA);
    await put(id, save("a\0b"));
    expect((await getNote(userA, id))?.draft.title).toBe("ab");
  });
});

it("restores a backup that is too long to save, so it can be shortened", () => {
  const draft = { title: "", bodyMd: "x".repeat(MAX_BODY_LENGTH + 1) };
  expect(noteDraftSchema.safeParse(draft).success).toBe(false);
  expect(noteBackupSchema.parse(draft)).toEqual(draft);
});

describe("Server Actions", () => {
  it("creates a note for the signed-in user and opens it", async () => {
    await expect(createNoteAction()).rejects.toMatchObject({
      digest: expect.stringMatching(/;\/notes\/[0-9a-f-]{36};/),
    });
    expect(await listBlankNotes(userA)).toHaveLength(1);
    expect(await listBlankNotes(userB)).toHaveLength(0);
  });

  it("deletes own notes only", async () => {
    const id = await createNote(userA);

    session.userId = userB;
    await deleteNoteAction(id);
    expect(await getNote(userA, id)).not.toBeNull();

    session.userId = userA;
    await deleteNoteAction("not-an-id");
    await deleteNoteAction(id);
    expect(await getNote(userA, id)).toBeNull();
  });

  it("does nothing for a signed-out visitor", async () => {
    const id = await createNote(userA);
    session.userId = null;

    await expect(createNoteAction()).rejects.toThrow("/login");
    await expect(deleteNoteAction(id)).rejects.toThrow("/login");
    expect(await listBlankNotes(userA)).toEqual([{ id }]);
  });

  it("opens a blank note again instead of adding another", async () => {
    await createNote(userB);
    const id = await createNote(userA);

    await expect(createNoteAction()).rejects.toMatchObject({
      digest: expect.stringContaining(`/notes/${id};`),
    });

    expect(await listBlankNotes(userA)).toEqual([{ id }]);
  });
});
