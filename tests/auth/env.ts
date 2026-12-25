import { randomUUID } from "node:crypto";

// Import this before anything that loads lib/auth, which reads these when it is first imported.

/** Different in every test file. Files run in parallel, and cleanup deletes by domain. */
export const EMAIL_DOMAIN = `${randomUUID()}.example`;
export const ADMIN_EMAIL = `owner@${EMAIL_DOMAIN}`;

Object.assign(process.env, {
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "test-only-secret-that-is-long-enough-0123456789",
  GOOGLE_CLIENT_ID: "test-google-id",
  GOOGLE_CLIENT_SECRET: "test-google-secret",
  GITHUB_CLIENT_ID: "test-github-id",
  GITHUB_CLIENT_SECRET: "test-github-secret",
  ADMIN_EMAIL: ` ${ADMIN_EMAIL.toUpperCase()} `,
});
