import { describe, expect, it } from "vitest";

import { loginMessage } from "@/app/login/message";

const FALLBACK = { isError: true, text: "Sign-in didn't work. Please try again." };

describe("loginMessage", () => {
  it("shows nothing on a normal visit", () => {
    expect(loginMessage({})).toBeNull();
  });

  it("confirms a verified email and a new password", () => {
    expect(loginMessage({ verified: "1" })).toMatchObject({ isError: false });
    expect(loginMessage({ reset: "1" })).toMatchObject({ isError: false });
  });

  it("shows the error when a verification link failed", () => {
    expect(loginMessage({ verified: "1", error: "TOKEN_EXPIRED" })).toEqual({
      isError: true,
      text: expect.stringContaining("expired"),
    });
  });

  it("says when signing out didn't end the session", () => {
    expect(loginMessage({ error: "SIGN_OUT_INCOMPLETE" })?.text).toContain("Sign out all");
  });

  it.each(["<b>call this number</b>", "constructor", "", ["TOKEN_EXPIRED", "x"]])(
    "never repeats text from the URL: %j",
    (error) => {
      expect(loginMessage({ error })).toEqual(FALLBACK);
    },
  );
});
