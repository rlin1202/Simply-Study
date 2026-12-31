// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { render } from "@testing-library/react";
import { expect, it, onTestFinished } from "vitest";

import { extensions } from "@/components/rich-text/extensions";
import { StaticText } from "@/components/rich-text/static-text";
import { toMarkdown } from "@/components/rich-text/use-text-editor";
import { parseMarkdown } from "@/lib/rich-text/markdown";

const TEXT = "# שלום\nمرحبا\n- واحد\n  - اثنان\n\n1. one\n\n- [ ] שיעור";

/** Only lists have a `dir`. One on their paragraphs would hide the letters from the list. */
const directions = (parent: Element) =>
  [...parent.querySelectorAll("[dir]")].map((block) => `${block.tagName} ${block.getAttribute("dir")}`);
const EXPECTED = ["UL auto", "UL auto", "OL auto", "UL auto"];

it("lets each list of shown text start where its letters start", () => {
  const { container } = render(<StaticText markdown={TEXT} />);
  expect(directions(container)).toEqual(EXPECTED);
});

it("does the same in the editor, also for new lists, and saves nothing of it", () => {
  const editor = new Editor({ extensions: extensions(""), content: parseMarkdown(TEXT), injectCSS: false });
  onTestFinished(() => editor.destroy());
  expect(directions(editor.view.dom)).toEqual(EXPECTED);
  expect(toMarkdown(editor.state.doc)).toBe(TEXT);

  editor.chain().insertContentAt(0, { type: "paragraph", content: [{ type: "text", text: "עוד" }] }).setTextSelection(1).toggleBulletList().run();
  expect(directions(editor.view.dom)).toEqual(["UL auto", ...EXPECTED]);
  expect(toMarkdown(editor.state.doc)).toBe(`- עוד\n${TEXT}`);
});
