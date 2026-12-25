import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const envFile = fileURLToPath(new URL("./.env", import.meta.url));

// Read the same file as drizzle-kit, so tests and migrations use one database.
// Variables that are already set (for example in CI) win over the file.
if (existsSync(envFile)) {
  loadEnvFile(envFile);
}

export default defineConfig({
  resolve: {
    // Reuse the "@/*" path from tsconfig.json instead of declaring it twice.
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
  },
});
