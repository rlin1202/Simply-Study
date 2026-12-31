/** Creates the test accounts in your local database: `pnpm db:seed` */
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import { SEED_PASSWORD, seedLocalDatabase } from "@/db/seed";
import { STUDENTS } from "@/db/seed/students";

// The first file that sets a variable wins, as in Next.js. So this fills the database of `pnpm dev`.
for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);

async function main(): Promise<string> {
  await seedLocalDatabase(process.env.DATABASE_URL);
  return [
    "The test accounts are ready. Log in at http://localhost:3000/login with one of these usernames:",
    ...STUDENTS.map(({ username, about }) => `  ${username.padEnd(10)} ${about}`),
    `The password is ${SEED_PASSWORD} for all of them.`,
  ].join("\n");
}

main().then(console.info, (error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
