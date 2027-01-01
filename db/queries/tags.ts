import { and, asc, count, DrizzleQueryError, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { tags, taskTags } from "@/db/schema";

import type { Tag } from "./tasks";

const tagColumns = { id: tags.id, name: tags.name, colorToken: tags.colorToken };

export async function listTags(userId: string): Promise<Tag[]> {
  return db
    .select(tagColumns)
    .from(tags)
    .where(eq(tags.userId, userId))
    .orderBy(asc(sql`lower(${tags.name})`));
}

export type TagWithTaskCount = Tag & { taskCount: number };

/** The user's tags, each with the number of tasks that use it, archived ones included. */
export async function listTagsWithTaskCounts(userId: string): Promise<TagWithTaskCount[]> {
  return (
    db
      .select({ ...tagColumns, taskCount: count(taskTags.taskId) })
      .from(tags)
      // A left join keeps tags that no task uses.
      .leftJoin(taskTags, and(eq(taskTags.userId, tags.userId), eq(taskTags.tagId, tags.id)))
      .where(eq(tags.userId, userId))
      .groupBy(tags.id)
      .orderBy(asc(sql`lower(${tags.name})`))
  );
}

/**
 * Creates a tag, or returns null if the user already has one with this name in any letter case.
 * The unique index decides, so two requests at once cannot both succeed.
 */
export async function createTag(
  userId: string,
  input: Pick<Tag, "name" | "colorToken">,
): Promise<Tag | null> {
  const [tag] = await db
    .insert(tags)
    .values({ ...input, userId })
    .onConflictDoNothing()
    .returning(tagColumns);
  return tag ?? null;
}

const UNIQUE_VIOLATION = "23505";

/**
 * Renames or recolors a tag, and leaves alone what is not in `input`. Tasks refer to its id, so this changes one row however many use it.
 * As in createTag, the unique index decides whether the name is free. A SELECT first could miss a
 * tag that another request is adding.
 */
export async function updateTag(
  userId: string,
  tagId: string,
  input: Partial<Pick<Tag, "name" | "colorToken">>,
): Promise<"saved" | "name-taken" | "not-found"> {
  try {
    const result = await db
      .update(tags)
      // The id changes nothing, but an update without any column is an error.
      .set({ id: tagId, name: input.name, colorToken: input.colorToken })
      .where(and(eq(tags.userId, userId), eq(tags.id, tagId)));
    return result.rowCount === 1 ? "saved" : "not-found";
  } catch (error) {
    const cause = error instanceof DrizzleQueryError ? error.cause : null;
    if (cause && "code" in cause && cause.code === UNIQUE_VIOLATION) return "name-taken";
    throw error;
  }
}

/** Deletes a tag and removes it from every task. Returns false if the user has no such tag. */
export async function deleteTag(userId: string, tagId: string): Promise<boolean> {
  const result = await db.delete(tags).where(and(eq(tags.userId, userId), eq(tags.id, tagId)));
  return result.rowCount === 1;
}
