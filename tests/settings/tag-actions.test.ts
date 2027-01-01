import { beforeEach, expect, it, vi } from "vitest";

import { deleteTagAction, updateTagAction } from "@/app/(app)/settings/tags/actions";
import { createTag, listTags } from "@/db/queries/tags";

import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({
  requireUserId: async () => {
    if (!session.userId) throw new Error("redirect to /login");
    return session.userId;
  },
}));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
const values = { name: "Algebra", colorToken: "danger" };
let userA: string;
let tag: NonNullable<Awaited<ReturnType<typeof createTag>>>;

beforeEach(async () => {
  userA = await createUser();
  tag = (await createTag(userA, { name: "Math", colorToken: "info" }))!;
  session.userId = userA;
});

it("changes and deletes the user's own tag", async () => {
  expect(await updateTagAction(tag.id, { ...values, name: " Algebra " })).toEqual({ ok: true });
  expect(await listTags(userA)).toEqual([{ id: tag.id, ...values }]);

  expect(await deleteTagAction(tag.id)).toEqual({ ok: true });
  expect(await listTags(userA)).toEqual([]);
  expect(await deleteTagAction(tag.id)).toMatchObject({ ok: false });
});

it("gives User B no way to change User A's tag, whatever the arguments claim", async () => {
  session.userId = await createUser();

  const attempts = [
    await updateTagAction(tag.id, { ...values, userId: userA }),
    await deleteTagAction(tag.id),
  ];

  expect(attempts.map((result) => result.ok)).toEqual([false, false]);
  expect(await listTags(userA)).toEqual([tag]);
});

it("does nothing for a signed-out visitor", async () => {
  session.userId = null;

  await expect(updateTagAction(tag.id, values)).rejects.toThrow("/login");
  await expect(deleteTagAction(tag.id)).rejects.toThrow("/login");
});

it.each([
  ["an empty name", { ...values, name: "  " }],
  ["a long name", { ...values, name: "x".repeat(31) }],
  ["an unfinished color", { ...values, colorToken: "#ff000" }],
  ["nothing", null],
])("refuses %s", async (_, invalid) => {
  expect(await updateTagAction(tag.id, invalid)).toMatchObject({ ok: false });
  expect(await listTags(userA)).toEqual([tag]);
});

it("explains a name that is taken and an id that is not one", async () => {
  await createTag(userA, { name: "Art", colorToken: "neutral" });

  expect(await updateTagAction(tag.id, { ...values, name: "art" })).toEqual({
    ok: false,
    error: "You already have a tag with this name.",
  });
  expect(await updateTagAction("not-an-id", values)).toMatchObject({ ok: false });
  expect(await deleteTagAction({ id: tag.id })).toMatchObject({ ok: false });
});

it("changes only what was sent, so an old tab can't undo another", async () => {
  expect(await updateTagAction(tag.id, { colorToken: "danger" })).toEqual({ ok: true });
  expect(await updateTagAction(tag.id, { name: "Algebra" })).toEqual({ ok: true });
  expect(await updateTagAction(tag.id, {})).toEqual({ ok: true });
  expect(await listTags(userA)).toEqual([{ id: tag.id, ...values }]);
});
