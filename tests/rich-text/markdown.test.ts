import { describe, expect, it } from "vitest";

import { parseMarkdown, plainText, writeMarkdown } from "@/lib/rich-text/markdown";
import type { Doc, Mark, TextNode } from "@/lib/rich-text/types";

const roundTrip = (text: string) => writeMarkdown(parseMarkdown(text));
const line = (...content: TextNode[]): Doc => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});
const text = (value: string, ...types: ("bold" | "italic" | "underline")[]): TextNode =>
  types.length
    ? { type: "text", text: value, marks: types.map((type) => ({ type }) as Mark) }
    : { type: "text", text: value };

describe("existing text", () => {
  // Every one of these was changed or lost by a general Markdown library.
  it.each([
    "Line one\nLine two\n\nPara",
    "a\n\n\n\nb with gaps\n",
    "Things:\n- temperature\n- pH\n\nAfter",
    "2 * 3 * 4 = 24 and 2*3*4",
    "snake_case_name and __init__ and **kwargs, *args",
    "a < b and c > d && e",
    "<div>html</div> <b>unclosed",
    "if (x<y) {\n    return *p;\n}",
    "    indented\n  - not in a list\n\ttab",
    "| a | b |\n|---|---|\n| 1 | 2 |",
    "```js\nlet a = 1;\n```",
    "> quote\n---\n#tag\n#### four",
    "1) first\n2) second",
    "2026. A good year",
    "1. a\n1. b\n1. c",
    "3. third\n4. fourth",
    "[ ] buy milk\n[x] done",
    "Tom & Jerry &amp; co",
    "C:\\new\\temp \\\\ \\[x^2\\] \\alpha",
    "note[1] and [ref] and [a](b)",
    "https://example.com/a_b_c?x=1&y=2, or (https://en.wikipedia.org/wiki/A_(b)).",
    "- a\n  - b\n    - c\n- d",
    "1. a\n   - b\n   - c\n2. d",
    "- [ ] todo\n- [x] done\n  - [ ] part",
    "- a\n\n- b\n  text after",
    "# One\n## Two\n### Three\n# ",
    "**b** *i* ***both*** <u>u</u> [site](https://a.example/x)",
    "",
    "\n",
  ])("comes back unchanged: %j", (value) => {
    expect(roundTrip(value)).toBe(value);
  });

  it("shows what it doesn't know as typed", () => {
    expect(plainText("| a | <i> |\n2*3*4")).toBe("| a | <i> |\n2*3*4");
  });
});

describe("reading", () => {
  it("reads formatting inside formatting", () => {
    expect(parseMarkdown("**a *b* c**")).toEqual(
      line(text("a ", "bold"), text("b", "bold", "italic"), text(" c", "bold")),
    );
  });

  it("makes no link of anything but web and mail addresses", () => {
    expect(JSON.stringify(parseMarkdown("[x](javascript:alert(1)) [y](data:text/html,1)"))).not.toContain(
      "link",
    );
  });

  it("reads nested lists", () => {
    const [list, ...rest] = parseMarkdown("- a\n    1. b\n    2. c\n- d").content;
    expect(rest).toEqual([]);
    expect(list).toMatchObject({
      type: "bulletList",
      content: [
        { content: [{ type: "paragraph" }, { type: "orderedList", content: [{}, {}] }] },
        { content: [{ type: "paragraph" }] },
      ],
    });
  });
});

describe("writing", () => {
  it.each([
    ["*not italic*", "\\*not italic\\*"],
    ["- not a list", "\\- not a list"],
    ["# not a heading", "\\# not a heading"],
    ["<u>not underlined</u>", "\\<u>not underlined\\</u>"],
  ])("keeps typed signs as text: %s", (typed, stored) => {
    expect(writeMarkdown(line(text(typed)))).toBe(stored);
    expect(parseMarkdown(stored)).toEqual(line(text(typed)));
  });

  it("leaves a space at the end out of the bold part", () => {
    expect(writeMarkdown(line(text("bold ", "bold"), text("word")))).toBe("**bold** word");
  });

  it("uses tags where stars would be unclear", () => {
    expect(writeMarkdown(line(text("un"), text("believ", "bold"), text("able")))).toBe(
      "un<b>believ</b>able",
    );
  });
});

/** The same "random" numbers in every run, so a failure can be repeated. */
function randomFrom(seed: number) {
  return (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * max);
  };
}

describe("any text", () => {
  const PIECES = ["*", "**", "***", "\\", "<b>", "</b>", "<u>", "</u>", "[", "](https://a.b)", "]",
    "https://a.b/c", " ", "a", "b1", ".", "(", ")", "\n", "- ", "  ", "1. ", "2. ", "# ", "[ ] ", "[x] ", "é", "😀"];

  it("never loses a letter, and reads the same after it was stored", () => {
    const random = randomFrom(7);
    for (let run = 0; run < 20_000; run++) {
      const value = Array.from({ length: 1 + random(12) }, () => PIECES[random(PIECES.length)]).join("");
      const doc = parseMarkdown(value);
      const stored = writeMarkdown(doc);
      expect(plainText(stored), JSON.stringify(value)).toBe(plainText(value));
      const again = parseMarkdown(stored);
      expect(parseMarkdown(writeMarkdown(again)), JSON.stringify(value)).toEqual(again);
    }
  });

  it("stores any formatting of any text", () => {
    const random = randomFrom(11);
    const marks = ["bold", "italic", "underline"] as const;
    for (let run = 0; run < 20_000; run++) {
      const nodes = Array.from({ length: 1 + random(4) }, () =>
        text(
          Array.from({ length: 1 + random(3) }, () => PIECES[random(PIECES.length)]).join("").replaceAll("\n", "n"),
          ...marks.filter(() => random(2) === 0),
        ),
      );
      const stored = writeMarkdown(line(...nodes));
      expect(plainText(stored), JSON.stringify(nodes)).toBe(nodes.map((node) => node.text).join(""));
    }
  });
});

describe("web addresses", () => {
  const url = "https://example.org";
  const link = { type: "link", attrs: { href: url } } as const;

  it("keeps a removed link away, and the formatting around it", () => {
    const doc = line(text("Important", "bold"), text(` ${url}`));
    expect(writeMarkdown(doc)).toBe(`**Important** \\${url}`);
    expect(parseMarkdown(writeMarkdown(doc))).toEqual(doc);
    expect(plainText(writeMarkdown(doc))).toBe(`Important ${url}`);
  });

  it("keeps a link apart from the letters right after it", () => {
    const doc = line(text("Bold", "bold"), text(" "), { type: "text", text: url, marks: [link] }, text("abc"));
    expect(parseMarkdown(writeMarkdown(doc))).toEqual(doc);
  });
});

/** The server reads each text that is saved, so no text may keep it busy. */
describe("the longest text", () => {
  // With a search of the whole line for each sign, one of these takes from 10 seconds to minutes.
  it.each([
    "*a ", "**a ", "*a **b ", "<u>a ", "<u><b>", "[a ", "[\\\\", "\\[a ", "\\", "[a](http://a", "http://a", ")", "*a* ", "**a** <u>*b*</u> ",
  ])("full of %j is read and written quickly", (piece) => {
    const value = `http://a${piece.repeat(200_000 / piece.length)} [x](http://a.b)`;
    expect(plainText(writeMarkdown(parseMarkdown(value)))).toBe(plainText(value));
  }, 5_000);
});
