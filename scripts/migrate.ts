/** Applies new migrations to your local database: `pnpm db:migrate` */
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import { migrateDatabase } from "@/db/migrate";

// Only this file, like drizzle-kit and the tests. Variables that are already set win.
if (existsSync(".env")) loadEnvFile(".env");

const { DATABASE_URL, DATABASE_CA_CERT } = process.env;

migrateDatabase(DATABASE_URL, DATABASE_CA_CERT).then(
  (database) => console.info(`The database ${database} is up to date.`),
  (error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  },
);
