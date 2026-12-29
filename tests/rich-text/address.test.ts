import { describe, expect, it } from "vitest";

import { toAddress } from "@/lib/rich-text/address";

describe("toAddress", () => {
  it.each([
    ["wikipedia.org", "https://wikipedia.org"],
    ["  http://example.org/a?b=c#d ", "http://example.org/a?b=c#d"],
    ["localhost:3000/notes", "https://localhost:3000/notes"],
    ["sam@example.org", "mailto:sam@example.org"],
    ["mailto:sam@example.org", "mailto:sam@example.org"],
  ])("reads %j", (typed, address) => expect(toAddress(typed)).toBe(address));

  it.each(["", "two words", "word", "javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "https://"])(
    "refuses %j",
    (typed) => expect(toAddress(typed)).toBeNull(),
  );
});
