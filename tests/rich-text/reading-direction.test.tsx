// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { render } from "@testing-library/react";
import { expect, it, onTestFinished } from "vitest";

import { extensions } from "@/components/rich-text/extensions";
import { StaticText } from "@/components/rich-text/static-text";
import { toMarkdown } from "@/components/rich-text/use-text-editor";
import { parseMarkdown } from "@/lib/rich-text/markdown";

const TEXT = "# שלום\nمرحبا\n- واحد\n  - اثنان\n\n1. one\n\n- [ ] שיעור";

/** A list that sets `dir` further in can't see its own letters, and its marks stay on the left. */
const directions = (parent: Element) =>
  [...parent.querySelectorAll("[dir]")].map((block) => {
    expect(block.parentElement!.closest("[dir]")).toBeNull();
    return `${block.tagName} ${block.getAttribute("dir")}`;
  });
const EXPECTED = ["H2 auto", "P auto", "UL auto", "P auto", "OL auto", "P auto", "UL auto"];

it("lets each outer block of shown text start where its letters start", () => {
  const { container } = render(<StaticText markdown={TEXT} />);
  expect(directions(container)).toEqual(EXPECTED);
});

it("does the same in the editor, also for new blocks, and saves nothing of it", () => {
  const editor = new Editor({ extensions: extensions(""), content: parseMarkdown(TEXT), injectCSS: false });
  onTestFinished(() => editor.destroy());
  expect(directions(editor.view.dom)).toEqual(EXPECTED);
  expect(toMarkdown(editor.state.doc)).toBe(TEXT);

  editor.commands.insertContentAt(0, { type: "paragraph", content: [{ type: "text", text: "עוד" }] });
  expect(directions(editor.view.dom)).toEqual(["P auto", ...EXPECTED]);
  expect(toMarkdown(editor.state.doc)).toBe(`עוד\n${TEXT}`);
});
