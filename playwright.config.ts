import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import { defineConfig, devices } from "@playwright/test";

import { AUTH_SECRET, BASE_URL, NO_DATABASE_URL } from "./tests/e2e/env";

// Same rule as vitest.config.mts: variables that are already set win over the file.
if (existsSync(".env")) loadEnvFile(".env");

/** Runs against a production build, so run `pnpm build` first. */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // No retries: a test that passes only sometimes should fail loudly.
  retries: 0,
  // GitHub's computers have four cores, and the default is half of them. The whole check may take 20 minutes.
  workers: process.env.CI ? 3 : undefined,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    timezoneId: "America/New_York",
  },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "phone", use: devices["Pixel 7"], grep: /@phone/ },
  ],
  webServer: [
    server(BASE_URL),
    // The same build with a database that refuses every connection.
    server(NO_DATABASE_URL, { DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:1/none" }),
  ],
});

function server(url: string, env: Record<string, string> = {}) {
  return {
    command: `pnpm start --port ${new URL(url).port}`,
    url: `${url}/login`,
    env: {
      BETTER_AUTH_URL: url,
      BETTER_AUTH_SECRET: AUTH_SECRET,
      // Empty values win over .env.local, so tests never send real email to made-up addresses.
      GMAIL_USER: "",
      GMAIL_APP_PASSWORD: "",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      ...env,
    },
  };
}
