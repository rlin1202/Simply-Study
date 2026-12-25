import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Matches @/db, @/db/index, **/db and **/db/index. A regex is used because the glob "**/db"
// would also block subpaths such as @/db/queries/*.
const RAW_DB_CLIENT = "(^|/)db(/index)?(\\.[cm]?[jt]s)?/?$";
const RAW_DB_MESSAGE =
  "Do not import the raw Drizzle client here. Use a function from @/db/queries instead.";

// Packages that can open their own connection. Without them, nobody can call new Pool().
const DB_DRIVER = "^(pg|drizzle-orm/node-postgres|@supabase/supabase-js)(/|$)";
const DB_DRIVER_MESSAGE =
  "Do not open a database connection here. Use a function from @/db/queries instead.";

/** Selectors for import("x") and import(`x`). A path built at runtime cannot be checked. */
function dynamicImportsOf(pattern, message) {
  // A "/" would end the regex inside a selector, so write it as an escape.
  const regex = `/${pattern.replaceAll("/", "\\u002F")}/`;
  return [
    { selector: `ImportExpression > Literal.source[value=${regex}]`, message },
    {
      selector: `ImportExpression > TemplateLiteral.source[expressions.length=0] > TemplateElement[value.cooked=${regex}]`,
      message,
    },
  ];
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Data-access guardrail: only db/** and tests/** may reach the database directly.
  {
    rules: {
      // Static imports and re-exports.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { regex: RAW_DB_CLIENT, message: RAW_DB_MESSAGE },
            { regex: DB_DRIVER, message: DB_DRIVER_MESSAGE },
          ],
        },
      ],
      // no-restricted-imports ignores import(), so match those calls in the syntax tree.
      "no-restricted-syntax": [
        "error",
        ...dynamicImportsOf(RAW_DB_CLIENT, RAW_DB_MESSAGE),
        ...dynamicImportsOf(DB_DRIVER, DB_DRIVER_MESSAGE),
      ],
    },
  },
  {
    files: ["db/**", "tests/**"],
    rules: {
      "no-restricted-imports": "off",
      "no-restricted-syntax": "off",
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
