import { and, asc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { tags } from "@/db/schema";

import type { Tag } from "./tasks";

const tagColumns = { id: tags.id, name: tags.name, colorToken: tags.colorToken };

export async function listTags(userId: string): Promise<Tag[]> {
  return db
    .select(tagColumns)
    .from(tags)
    .where(eq(tags.userId, userId))
    .orderBy(asc(sql`lower(${tags.name})`));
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

/** Deletes a tag and removes it from every task. Returns false if the user has no such tag. */
export async function deleteTag(userId: string, tagId: string): Promise<boolean> {
  const result = await db.delete(tags).where(and(eq(tags.userId, userId), eq(tags.id, tagId)));
  return result.rowCount === 1;
}
