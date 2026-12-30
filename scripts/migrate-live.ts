/** Applies new migrations to the live database, for Ryan only: `pnpm db:migrate:live` */
import { migrateLiveDatabase } from "@/db/migrate";

migrateLiveDatabase().then(
  (database) => console.info(`The live database ${database} is up to date.`),
  (error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  },
);
