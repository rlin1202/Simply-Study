import { expect, test } from "vitest";

import { db } from "@/db";

test("resolves the @/ alias", () => {
  expect(db).toBeDefined();
});

test("has DATABASE_URL", () => {
  expect(process.env.DATABASE_URL).toBeTruthy();
});
