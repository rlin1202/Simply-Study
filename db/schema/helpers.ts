import { sql, type SQL } from "drizzle-orm";
import { timestamp, type AnyPgColumn } from "drizzle-orm/pg-core";

/** An instant in time. Always `timestamptz`, never a bare `timestamp`. */
export const instant = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Spread into a table to add `created_at` and `updated_at`.
 * `updated_at` is bumped by Drizzle on update, so raw SQL updates must set it themselves.
 */
export const timestamps = () => ({
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/**
 * Builds `col IN ('a', 'b')` for a CHECK constraint, so the TypeScript union and the
 * database rule come from one list. The values are inlined because DDL cannot take bind
 * parameters: only pass hard-coded constants, never user input.
 */
export const isOneOf = (column: AnyPgColumn, values: readonly string[]): SQL =>
  sql`${column} IN (${sql.raw(values.map((value) => `'${value}'`).join(", "))})`;
