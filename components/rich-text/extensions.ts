import { type AnyExtension, Extension, InputRule, markInputRule } from "@tiptap/core";
import { Bold } from "@tiptap/extension-bold";
import { Document } from "@tiptap/extension-document";
import { Heading } from "@tiptap/extension-heading";
import { Italic } from "@tiptap/extension-italic";
import { Link } from "@tiptap/extension-link";
import {
  BulletList,
  ListItem,
  ListKeymap,
  OrderedList,
  TaskItem,
  TaskList,
} from "@tiptap/extension-list";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { Underline } from "@tiptap/extension-underline";
import { Placeholder, UndoRedo } from "@tiptap/extensions";
import type { Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { isSafeAddress } from "@/lib/rich-text/address";
import { isWholeAddress } from "@/lib/rich-text/inline";
import { listStart } from "@/lib/rich-text/markdown";

/** The first line of an item is a paragraph, and only more lists can follow it. */
const ITEM_CONTENT = "paragraph (bulletList | orderedList | taskList)*";

/**
 * Typing "- ", "1. " or "# " starts a list or heading. Tiptap counts Enter as a space too, so a line
 * with only a "-" would become a list.
 */
const onlyOnSpace = (rules: InputRule[] = []) =>
  rules.map((rule) =>
    rule.find instanceof RegExp
      ? new InputRule({ ...rule, find: new RegExp(rule.find.source.replace(/\\s\$$/, " $")) })
      : rule,
  );

/**
 * Typing **bold** or *italic*. The stars have to touch the text, as in lib/rich-text/inline.ts, or
 * "2 * 3 * 4" would lose its signs. Tiptap also reads "__init__", which has to stay as typed too.
 */
const TYPED_BOLD = /(?:^|\s)(\*\*([^*\s]|[^*\s][^*]*[^*\s])\*\*)$/;
const TYPED_ITALIC = /(?:^|\s)(\*([^*\s]|[^*\s][^*]*[^*\s])\*)$/;

type Level = 1 | 2 | 3;

/**
 * Arabic and Hebrew start on the right, and the first letter of each block decides. Only the outer
 * blocks get this: the browser skips parts with a `dir` of their own, so a list would not see its
 * letters and leave its marks on the left. Tiptap's own `textDirection` sets it everywhere.
 *
 * It is only for the screen and not a part of the text. O(outer blocks) for each change.
 */
const readingDirection = () =>
  new Plugin<DecorationSet>({
    state: {
      init: (_config, { doc }) => directions(doc),
      apply: (change, last) => (change.docChanged ? directions(change.doc) : last),
    },
    props: {
      decorations(state) {
        return this.getState(state);
      },
    },
  });

function directions(doc: Node): DecorationSet {
  const blocks: Decoration[] = [];
  doc.forEach((block, at) => {
    blocks.push(Decoration.node(at, at + block.nodeSize, { dir: "auto" }));
  });
  return DecorationSet.create(doc, blocks);
}

/** Exactly what lib/rich-text/markdown.ts can store. Pasted text loses everything else. */
export const extensions = (placeholder: string): AnyExtension[] => [
  Document,
  Text,
  Paragraph.extend({
    // Pasted code keeps its lines.
    parseHTML: () => [{ tag: "p" }, { tag: "pre", preserveWhitespace: "full" }],
  }),
  // The page's <h1> is its title, so a first-level heading in the text is an <h2>.
  Heading.configure({ levels: [1, 2, 3] }).extend({
    parseHTML: () =>
      [1, 1, 2, 3, 3, 3].map((level, i) => ({ tag: `h${i + 1}`, attrs: { level: level as Level } })),
    addInputRules() {
      return onlyOnSpace(this.parent?.());
    },
    renderHTML: ({ node }) => [`h${node.attrs.level + 1}`, 0],
  }),
  // No rules for pasted text, because use-text-editor.ts already reads the Markdown in it.
  Bold.extend({
    addInputRules() {
      return [markInputRule({ find: TYPED_BOLD, type: this.type })];
    },
    addPasteRules: () => [],
  }),
  Italic.extend({
    addInputRules() {
      return [markInputRule({ find: TYPED_ITALIC, type: this.type })];
    },
    addPasteRules: () => [],
  }),
  Underline,
  Link.configure({
    openOnClick: false,
    linkOnPaste: true,
    shouldAutoLink: isWholeAddress,
    isAllowedUri: (url) => isSafeAddress(url),
  }),
  BulletList.extend({
    addInputRules() {
      return onlyOnSpace(this.parent?.());
    },
  }),
  OrderedList.extend({
    // Without letters and Roman numerals, which Markdown doesn't have.
    addAttributes: () => ({
      start: {
        default: 1,
        parseHTML: (list) => listStart(Number.parseInt(list.getAttribute("start") ?? "1", 10)),
      },
    }),
    // It would turn pasted "a. text" into such a list. use-text-editor.ts reads pasted text.
    addProseMirrorPlugins: () => [],
    addInputRules() {
      return onlyOnSpace(this.parent?.()).map(
        (rule) => new InputRule({ ...rule, find: /^(0|[1-9]\d{0,8})\. $/ }),
      );
    },
  }),
  ListItem.extend({ content: ITEM_CONTENT }),
  TaskList,
  TaskItem.extend({
    content: ITEM_CONTENT,
    addInputRules() {
      return onlyOnSpace(this.parent?.());
    },
    addNodeView() {
      const create = this.parent?.();
      if (!create) return null;
      return (props) => {
        const view = create(props);
        const checkbox = (view.dom as HTMLElement).querySelector("input");
        // Tiptap moves the focus into the text in the next frame. Someone who ticks a box with the
        // keyboard goes on from the box.
        checkbox?.addEventListener("change", () => {
          if (checkbox.matches(":focus-visible")) requestAnimationFrame(() => checkbox.focus());
        });
        return view;
      };
    },
  }).configure({
    // Lets Tab indent an item.
    nested: true,
    a11y: { checkboxLabel: (node) => node.firstChild?.textContent || "Empty item" },
  }),
  ListKeymap,
  UndoRedo,
  Placeholder.configure({ placeholder }),
  Extension.create({
    name: "readingDirection",
    addProseMirrorPlugins: () => [readingDirection()],
  }),
  Extension.create({
    name: "plainEnter",
    // One line is one paragraph, so there is no second kind of line break.
    addKeyboardShortcuts: () => ({ "Shift-Enter": ({ editor }) => editor.commands.enter() }),
  }),
];
