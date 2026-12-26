import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import { defineConfig, devices } from "@playwright/test";

import { AUTH_SECRET, BASE_URL } from "./tests/e2e/env";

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
  webServer: {
    command: `pnpm start --port ${new URL(BASE_URL).port}`,
    url: `${BASE_URL}/login`,
    env: {
      BETTER_AUTH_URL: BASE_URL,
      BETTER_AUTH_SECRET: AUTH_SECRET,
      // Empty values win over .env.local, so tests never send real email to made-up addresses.
      GMAIL_USER: "",
      GMAIL_APP_PASSWORD: "",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
    },
  },
});
