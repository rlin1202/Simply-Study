import { describe, expect, it } from "vitest";

import { isOnlyAddress, splitAtAddresses } from "@/lib/rich-text/inline";
import { parseMarkdown, plainText, writeMarkdown } from "@/lib/rich-text/markdown";
import type { Block, Doc, List, Mark, Paragraph, TextNode } from "@/lib/rich-text/types";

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
    "007. Bond",
    "5551234567. A phone number",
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

  it.each([
    ["(https://a.example/A_(b)).", "https://a.example/A_(b)"],
    ["(https://a.example/x)", "https://a.example/x"],
    ["“https://a.example/x”, and", "https://a.example/x"],
    ["‘https://a.example/x’", "https://a.example/x"],
    ["https://a.example/it’s", "https://a.example/it’s"],
    ["資料はこちら：https://a.example/x。次に読む", "https://a.example/x"],
    ["詳しくはhttps://a.example/x）を", "https://a.example/x"],
    ["انظر https://a.example/x، ثم اكتب", "https://a.example/x"],
    ["यह https://a.example/x। अब", "https://a.example/x"],
    ["https://a.example/wiki/心理学 https", "https://a.example/wiki/心理学"],
  ])("leaves the punctuation around an address out of it: %s", (typed, address) => {
    expect(splitAtAddresses(typed).find(({ href }) => href)?.href).toBe(address);
    expect(JSON.stringify(parseMarkdown(typed))).toContain(JSON.stringify({ href: address }));
    expect(roundTrip(typed)).toBe(typed);
  });

  it("makes no link in the middle of a word", () => {
    for (const text of ["xhttps://a.example/x", "éhttps://a.example/x"]) {
      expect(splitAtAddresses(text)).toEqual([{ text }]);
      expect(JSON.stringify(parseMarkdown(text))).not.toContain("link");
    }
  });

  it("links a typed address by itself only if nothing of the sentence is in it", () => {
    expect(["https://a.example/x", "https://a.example/x。次", "a.example"].map(isOnlyAddress)).toEqual([true, false, false]);
    expect(["https://a.example/?f[id]=12", "https://a.example/*/b"].map(isOnlyAddress)).toEqual([true, true]);
    expect(["https://a.example/x”", "https://a.example/x»", "https://a.example/A_(b)"].map(isOnlyAddress)).toEqual([false, false, true]);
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
    "https://a.b/c", " ", "a", "b1", ".", "(", ")", "\n", "- ", "  ", "1. ", "2. ", "# ", "[ ] ", "[x] ", "é", "😀",
    "HTTPS://A.b", "](mailto:", "1000. ", "01. ", "\t", "\r", "\u00a0", "\u2028", "<", ">", "\"", "~"];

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

  /** Each character with its formatting. Whether a space is bold can't be seen, so it may change. */
  const look = (content: TextNode[] = []) =>
    content.flatMap(({ text, marks = [] }) =>
      [...text].map((character) =>
        /\s/.test(character)
          ? character
          : [
              character,
              ...marks.map((mark) => (mark.type === "link" ? mark.attrs.href : mark.type)).sort(),
            ].join(),
      ),
    );
  /** Each line as someone sees it. Two bulleted lists without a line in between look like one. */
  const linesOf = (block: Block, depth = 0): unknown[] => {
    if (block.type === "heading") return [[block.type, block.attrs.level, look(block.content)]];
    if (block.type === "paragraph") return [[block.type, look(block.content)]];
    return block.content.flatMap((item, i) => {
      const [first, ...lists] = item.content;
      const sign =
        block.type === "orderedList"
          ? block.attrs.start + i
          : item.type === "taskItem"
            ? item.attrs.checked
            : "bullet";
      return [[depth, sign, look(first.content)], ...lists.flatMap((list) => linesOf(list, depth + 1))];
    });
  };

  it("stores every document that the editor can hold", () => {
    const random = randomFrom(11);
    const pick = <T,>(values: T[]) => values[random(values.length)];
    const anyLine = (): Paragraph => ({
      type: "paragraph",
      content: Array.from({ length: random(5) }, () => {
        const marks: Mark[] = [{ type: "bold" }, { type: "italic" }, { type: "underline" }];
        const href = pick(["https://c.d", "HTTPS://C.D", "https://c.d/*a**", "mailto:a@b.c", "https://c.d/[x]\\"]);
        marks.push({ type: "link", attrs: { href } });
        return {
          type: "text",
          text: Array.from({ length: 1 + random(3) }, () => pick(PIECES)).join("").replace(/[\r\n]/g, "n"),
          marks: marks.filter(() => random(3) === 0),
        };
      }),
    });
    const anyList = (depth = 0): List => {
      const anyLists = () => Array.from({ length: depth < 2 ? random(3) : 0 }, () => anyList(depth + 1));
      const length = 1 + random(3);
      const items = <T,>(item: () => T) => Array.from({ length }, item);
      if (random(3) === 0) {
        return {
          type: "taskList",
          content: items(() => ({
            type: "taskItem",
            attrs: { checked: random(2) === 0 },
            content: [anyLine(), ...anyLists()],
          })),
        };
      }
      const content = items(() => ({
        type: "listItem" as const,
        content: [anyLine(), ...anyLists()] as [Paragraph, ...List[]],
      }));
      return random(2) === 0
        ? { type: "bulletList", content }
        : { type: "orderedList", attrs: { start: pick([0, 1, 9, 99, 998, 2026]) }, content };
    };
    const anyBlock = (): Block =>
      pick<() => Block>([
        anyLine,
        anyList,
        () => ({ ...anyLine(), type: "heading", attrs: { level: 1 + random(3) } }),
      ])();
    for (let run = 0; run < 8_000; run++) {
      const doc: Doc = { type: "doc", content: Array.from({ length: 1 + random(3) }, anyBlock) };
      const stored = writeMarkdown(doc);
      expect(
        parseMarkdown(stored).content.flatMap((block) => linesOf(block)),
        JSON.stringify([doc, stored]),
      ).toEqual(doc.content.flatMap((block) => linesOf(block)));
    }
  }, 30_000);
});

it.each(["*a*", "a\\", "[a]\\"])("keeps a link on %j", (value) => {
  const marks: Mark[] = [{ type: "link", attrs: { href: "https://example.org" } }];
  const doc = line({ type: "text", text: value, marks });
  expect(parseMarkdown(writeMarkdown(doc))).toEqual(doc);
});

it("keeps an address in capitals, and the formatting before it", () => {
  const marks: Mark[] = [{ type: "link", attrs: { href: "HTTPS://EXAMPLE.ORG" } }];
  const doc = line(text("Important", "bold"), text(" "), { type: "text", text: "site", marks });
  expect(writeMarkdown(doc)).toBe("**Important** [site](HTTPS://EXAMPLE.ORG)");
  expect(parseMarkdown(writeMarkdown(doc))).toEqual(doc);
});

it("keeps one list past 999", () => {
  const value = "998. a\n999. b\n1000. c\n1001. d";
  expect(parseMarkdown(value).content).toHaveLength(1);
  expect(roundTrip(value)).toBe(value);
});

it("keeps typed square brackets in a bullet as text", () => {
  const doc = {
    type: "doc",
    content: [{ type: "bulletList", content: [{ type: "listItem", content: line(text("[ ] buy milk")).content }] }],
  } as Doc;
  expect(writeMarkdown(doc)).toBe("- \\[ ] buy milk");
  expect(parseMarkdown("- \\[ ] buy milk")).toEqual(doc);
});

/** The server reads each text that is saved, so no text may keep it busy. */
describe("the longest text", () => {
  // With a search of the whole line for each sign, one of these takes from 10 seconds to minutes.
  it.each([
    "*a ", "**a ", "*a **b ", "<u>a ", "<u><b>", "[a ", "[\\\\", "\\[a ", "\\", "[a](http://a", "http://a", ")", "*a* ", "**a** <u>*b*</u> ",
    "**a\\\\** ", "[a\\\\](http://a) ", "[a\\](\\http://a) ",
    "[a](http://a)[b](http://b)", "http://a http://b ", "**[a](http://a)***[b](http://b)*",
  ])("full of %j is read and written quickly", (piece) => {
    const value = `http://a${piece.repeat(1_000_000 / piece.length)} [x](http://a.b)`;
    expect(plainText(writeMarkdown(parseMarkdown(value)))).toBe(plainText(value));
  }, 10_000);
});
