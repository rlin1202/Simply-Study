import { defineConfig } from "drizzle-kit";

import { connectionSettings } from "./db/connection";

const { DATABASE_URL, DATABASE_CA_CERT } = process.env;

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: connectionSettings(DATABASE_URL, DATABASE_CA_CERT),
});
