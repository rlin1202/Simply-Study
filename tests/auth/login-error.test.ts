import { describe, expect, it } from "vitest";

import { loginErrorMessage } from "@/app/login/error-message";

describe("loginErrorMessage", () => {
  it("shows nothing without an error", () => {
    expect(loginErrorMessage(undefined)).toBeNull();
  });

  it("explains an email that was not invited", () => {
    expect(loginErrorMessage("email_not_allowed")).toMatch(/invited/);
  });

  it.each(["<b>call this number</b>", "constructor", "", ["email_not_allowed", "x"]])(
    "never repeats text from the URL: %j",
    (code) => {
      expect(loginErrorMessage(code)).toBe("Sign-in didn't work. Please try again.");
    },
  );
});
