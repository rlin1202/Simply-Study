"use server";

import { refresh } from "next/cache";

import { deleteTag, updateTag } from "@/db/queries/tags";
import { requireUserId } from "@/lib/auth/session";
import { tagIdSchema, tagInputSchema } from "@/lib/tasks/input";

/** The user comes from the session, and the arguments are unknown until they are checked. */

export type TagActionResult = { ok: true } | { ok: false; error: string };

const fail = (error: string): TagActionResult => ({ ok: false, error });
const GONE = "This tag is no longer there. It may have been deleted in another tab.";

/** `values` has only what was changed: the name, the color or both. */
export async function updateTagAction(tagId: unknown, values: unknown): Promise<TagActionResult> {
  const userId = await requireUserId();
  const id = tagIdSchema.safeParse(tagId);
  if (!id.success) return fail(GONE);
  const input = tagInputSchema.partial().safeParse(values);
  if (!input.success) return fail(input.error.issues[0].message);

  const outcome = await updateTag(userId, id.data, input.data);
  if (outcome === "name-taken") return fail("You already have a tag with this name.");
  refresh();
  return outcome === "saved" ? { ok: true } : fail(GONE);
}

export async function deleteTagAction(tagId: unknown): Promise<TagActionResult> {
  const userId = await requireUserId();
  const id = tagIdSchema.safeParse(tagId);
  if (!id.success) return fail(GONE);

  const deleted = await deleteTag(userId, id.data);
  refresh();
  return deleted ? { ok: true } : fail(GONE);
}
