import { describe, expect, it } from "vitest";

import { signUpSchema, usernameSchema } from "@/lib/auth/input";
import { splitName } from "@/lib/auth/provider-names";

describe("usernameSchema", () => {
  it.each([
    ["Ryan", "ryan"],
    [" a_1 ", "a_1"],
    ["x".repeat(30), "x".repeat(30)],
  ])("accepts %j as %j", (value, expected) => {
    expect(usernameSchema.parse(value)).toBe(expected);
  });

  // "ſ" is an old letter s that some case conversions turn into a normal one.
  it.each(["ab", "x".repeat(31), "a@b.c", "a b", "a-b", "ryаn", "ſam", "abc\n1", ""])(
    "refuses %j",
    (value) => {
      expect(usernameSchema.safeParse(value).success).toBe(false);
    },
  );
});

it("says which letters a username can have, because é is a letter too", () => {
  expect(usernameSchema.safeParse("josé").error?.issues[0].message).toBe(
    "Use only the letters a to z, numbers and underscores.",
  );
});

describe("signUpSchema", () => {
  const valid = {
    firstName: "Ada",
    lastName: "Lovelace",
    username: "ada",
    email: "Ada@Example.test",
    password: "twelve chars",
  };

  it("accepts a complete form and lowercases the email", () => {
    expect(signUpSchema.parse(valid).email).toBe("ada@example.test");
  });

  it.each([
    ["firstName", "  "],
    ["lastName", "x".repeat(51)],
    ["lastName", "Love\nlace"],
    ["email", "ada"],
    ["password", "eleven char"],
    ["password", "x".repeat(129)],
  ])("refuses %s %j", (field, value) => {
    expect(signUpSchema.safeParse({ ...valid, [field]: value }).success).toBe(false);
  });
});

describe("splitName", () => {
  it.each([
    ["Ada Lovelace", "Ada", "Lovelace"],
    ["Ada King Lovelace", "Ada", "King Lovelace"],
    ["Ada", "Ada", undefined],
    ["", undefined, undefined],
    [null, undefined, undefined],
  ])("splits %j", (name, firstName, lastName) => {
    expect(splitName(name)).toEqual({ firstName, lastName });
  });
});
