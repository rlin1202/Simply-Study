// @vitest-environment jsdom
import { getSchema } from "@tiptap/core";
import { DOMParser as Parser } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";

import { extensions } from "@/components/rich-text/extensions";
import { readPastedHtml } from "@/components/rich-text/pasted-html";
import { toMarkdown } from "@/components/rich-text/use-text-editor";

const schema = getSchema(extensions(""));

/** What the note holds after pasting this. */
function pasted(html: string) {
  const field = document.createElement("div");
  field.innerHTML = readPastedHtml(html);
  return toMarkdown(Parser.fromSchema(schema).parse(field));
}

describe("pasted lines", () => {
  it.each([
    ["Dear class,<br>the exam", "Dear class,\nthe exam"],
    ["<div>One<br><br>Two<br></div><div><br></div><div>Three</div>", "One\n\nTwo\n\nThree"],
    ["<p>a <b>b<br>c</b> d</p><p>e</p>", "a **b**\n**c** d\ne"],
    ["<ul><li>a<br>b<ul><li>c</li></ul></li><li>d</li></ul>", "- a\n- b\n  - c\n- d"],
    ["<p><br></p><p>x</p>", "\nx"],
    ["<pre>a<br>  b</pre>", "a\n  b"],
    ["<div>a<br><p>b<br>c</p></div>", "a\nb\nc"],
  ])("%s", (html, markdown) => {
    expect(pasted(html)).toBe(markdown);
  });
});

describe("pasted tables", () => {
  const table = (...rows: string[]) => `<table>${rows.map((row) => `<tr>${row}</tr>`).join("")}</table>`;
  it.each([
    [`Before${table("<th>Term</th><th>Meaning</th>", "<td><p>a</p></td><td>b <i>c</i><br></td>")}after`, "Before\nTerm | Meaning\na | b *c*\nafter"],
    [table("<td>1</td><td><br></td><td>3</td>"), "1 | | 3"],
    // The layout of an email, not a table for the reader.
    [table(`<td>${table("<td>Menu</td><td>Home</td>")}<p>Hello,</p><p>see<br>you</p></td><td>Footer</td>`), "Menu | Home\nHello,\nsee\nyou\nFooter"],
  ])("%s", (html, markdown) => {
    expect(pasted(html)).toBe(markdown);
  });
});

it("leaves everything else alone, and is quick with a long text", () => {
  const plain = '<p data-pm-slice="1 1 []">a</p>';
  expect(readPastedHtml(plain)).toBe(plain);
  const lines = Array.from({ length: 5000 }, (_, i) => `line ${i}`);
  expect(pasted(lines.join("<br>"))).toBe(lines.join("\n"));
});
