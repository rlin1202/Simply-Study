import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { extensions } from "@/components/rich-text/extensions";
import { toMarkdown } from "@/components/rich-text/use-text-editor";
import { parseMarkdown } from "@/lib/rich-text/markdown";

const schema = getSchema(extensions(""));

describe("the editor", () => {
  it.each([
    "",
    "One\n\n\nTwo  spaces ",
    "# A\n## B\n### C",
    "**b** *i* <u>u</u> [l](https://example.org/a_b) https://example.org",
    "1. a\n   - b\n     - [x] c\n2. d\n\n- [ ] e\ntext",
    "| a | b |\n|---|---|\n<div>\n```js\nx * y * z\n```\n    indented\n---",
    "\\# not a heading\n\\- not a list",
  ])("holds and returns %j unchanged", (markdown) => {
    const doc = schema.nodeFromJSON(parseMarkdown(markdown));
    doc.check();
    expect(toMarkdown(doc)).toBe(markdown);
    // From the cache.
    expect(toMarkdown(doc)).toBe(markdown);
  });

  it("writes only a changed block again, and knows what stands before it", () => {
    const doc = schema.nodeFromJSON(parseMarkdown("- a\n\n  b"));
    // Straight after a list, the same line would read as part of it.
    const moved = doc.copy(doc.content.cut(0, 0).append(doc.content.cut(0, doc.child(0).nodeSize)).append(doc.content.cut(doc.content.size - doc.lastChild!.nodeSize)));
    expect(parseMarkdown(toMarkdown(moved)).content).toEqual(moved.toJSON().content);
  });
});
