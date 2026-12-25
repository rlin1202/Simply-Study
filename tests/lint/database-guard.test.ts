import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

/** Checks the data-access guardrail in eslint.config.mjs against the project's real config. */

const GUARD_RULES = ["no-restricted-imports", "no-restricted-syntax"];

let eslint: ESLint;

beforeAll(async () => {
  eslint = new ESLint();
  // The first run loads the Next.js config, which is slow. Do it outside the tests' timeout.
  await eslint.lintText("", { filePath: "app/example.ts" });
}, 60_000);

/** Lints code as if it were saved at filePath, and returns how often the guard fired. */
async function guardErrors(code: string, filePath: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath });
  expect(result.fatalErrorCount).toBe(0);
  return result.messages.filter((m) => m.ruleId && GUARD_RULES.includes(m.ruleId)).length;
}

const BLOCKED = [
  `import { db } from "@/db";`,
  `import { db } from "../db/index";`,
  `export { db } from "@/db";`,
  `const { db } = await import("@/db");`,
  `const { db } = await import("../db/index.ts");`,
  "const { db } = await import(`@/db`);",
  `import { Pool } from "pg";`,
  `import { Client as C } from "pg";`,
  `const { Pool } = await import("pg");`,
  `import { drizzle } from "drizzle-orm/node-postgres";`,
  `const { drizzle } = await import("drizzle-orm/node-postgres");`,
  `import { createClient } from "@supabase/supabase-js";`,
];

const ALLOWED = [
  `import { listTasks } from "@/db/queries/tasks";`,
  `const { listTasks } = await import("@/db/queries/tasks");`,
  `const chart = await import("@/components/chart");`,
  `import { eq } from "drizzle-orm";`,
  `import x from "pg-format";`,
];

describe("database access guard", () => {
  it.each(BLOCKED)("blocks in app/: %s", async (code) => {
    expect(await guardErrors(code, "app/example.ts")).toBe(1);
  });

  it.each(ALLOWED)("allows in app/: %s", async (code) => {
    expect(await guardErrors(code, "app/example.ts")).toBe(0);
  });

  it.each(["db/example.ts", "tests/example.ts"])("allows everything in %s", async (filePath) => {
    for (const code of BLOCKED) expect(await guardErrors(code, filePath)).toBe(0);
  });
});
