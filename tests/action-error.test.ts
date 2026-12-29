import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { expect, it } from "vitest";

import { actionError, APP_UPDATED } from "@/lib/action-error";

it("asks for a reload only when the action is from an older version of the app", () => {
  expect(actionError(new UnrecognizedActionError("gone"), "Not saved.")).toBe(APP_UPDATED);
  expect(actionError(new TypeError("Failed to fetch"), "Not saved.")).toBe("Not saved.");
});
