import { createHash } from "node:crypto";

/**
 * A short text that changes whenever anything in `form` does. A form sends back the version it
 * loaded, so a save can tell that another tab was faster.
 */
export const versionOf = (form: object): string =>
  createHash("sha256").update(JSON.stringify(form)).digest("hex");
