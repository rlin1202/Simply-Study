import { Client } from "pg";
import { afterAll, beforeAll } from "vitest";

/**
 * The job works for all students together, and test files share one database. So a file that runs
 * the job, or reads what it remembers about failed emails, calls this and waits until no other one does.
 */
export function oneJobAtATime() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  beforeAll(async () => {
    await client.connect();
    await client.query("SELECT pg_advisory_lock(hashtext('tests of the job'))");
  }, 60_000);
  // The lock ends with its connection.
  afterAll(() => client.end());
}
