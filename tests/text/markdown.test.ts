import { describe, expect, it } from "vitest";

import { countWords, excerptOf } from "@/lib/text/markdown";

describe("countWords", () => {
  it.each([
    ["", 0],
    ["  \n ", 0],
    ["one two", 2],
    ["## Don't count **marks** - or 2 dashes", 6],
    ["我喜欢学习", 3],
  ])("counts %j as %i", (text, expected) => {
    expect(countWords(text)).toBe(expected);
  });
});

describe("excerptOf", () => {
  it("puts the text on one line without the common Markdown marks", () => {
    const text = "# Chapter 1\n\n- **Cells** and `DNA`\n1. see [the book](https://example.test)\n> done";
    expect(excerptOf(text)).toBe("Chapter 1 Cells and DNA see the book done");
  });

  it("keeps characters that only look like marks", () => {
    expect(excerptOf("2 * 3 = 6, snake_case #tag")).toBe("2 * 3 = 6, snake_case #tag");
  });

  it("cuts long text without splitting an emoji", () => {
    expect(excerptOf("🎓".repeat(200))).toBe(`${"🎓".repeat(140)}…`);
  });
});
