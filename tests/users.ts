import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach } from "vitest";

import { db } from "@/db";
import { user } from "@/db/schema";

/**
 * Returns a function that creates users. They are deleted after each test, and their rows go
 * with them. Only ids made here are deleted, because test files share one database.
 */
export function testUserFactory() {
  const ids: string[] = [];
  afterEach(async () => {
    if (ids.length > 0) await db.delete(user).where(inArray(user.id, ids.splice(0)));
  });
  return async function createUser(): Promise<string> {
    const id = `test-${randomUUID()}`;
    ids.push(id);
    await db.insert(user).values({ id, name: "Test User", email: `${id}@example.test` });
    return id;
  };
}
