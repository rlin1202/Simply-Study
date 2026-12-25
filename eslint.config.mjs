import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Data-access guardrail: only db/** and tests/** may import the raw Drizzle client.
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              // Matches @/db, @/db/index, **/db and **/db/index. A regex is used because
              // the glob "**/db" would also block subpaths such as @/db/queries/*.
              regex: "(^|/)db(/index)?(\\.[cm]?[jt]s)?/?$",
              message:
                "Do not import the raw Drizzle client here. Use a function from @/db/queries instead.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["db/**", "tests/**"],
    rules: {
      "no-restricted-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
