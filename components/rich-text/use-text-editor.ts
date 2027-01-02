import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { useEditor } from "@tiptap/react";
import { useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

import { isList, parseMarkdown, writeBlock } from "@/lib/rich-text/markdown";
import type { Block } from "@/lib/rich-text/types";

import { extensions } from "./extensions";
import { readPastedHtml } from "./pasted-html";

/** The parent of the text and its buttons, see text-toolbar.tsx. */
const WRITING = ".group\\/writing";

/** What the rest of the page may do with the text, whatever field it is in. */
export type TextHandle = { focus: () => void };

/**
 * ProseMirror never changes a block but replaces it, so one that is still the same object still
 * has the same Markdown. A key press then costs one block instead of the whole text.
 */
const written = new WeakMap<Node, { afterList?: string; afterText?: string }>();

function writeNode(node: Node, isAfterList: boolean): string {
  let known = written.get(node);
  if (!known) written.set(node, (known = {}));
  const key = isAfterList ? "afterList" : "afterText";
  return (known[key] ??= writeBlock(node.toJSON() as Block, isAfterList));
}

export function toMarkdown(parent: Pick<Node, "forEach" | "maybeChild">): string {
  const lines: string[] = [];
  parent.forEach((node, _offset, i) => {
    lines.push(writeNode(node, isList(parent.maybeChild(i - 1)?.type.name ?? "")));
  });
  return lines.join("\n");
}

/**
 * How much of the top is covered, by the bars of an open note or beside a running timer by more: the
 * timer, the save row and the formatting buttons. ProseMirror reads it each time it scrolls.
 */
const ROOM = {
  get top() {
    const bar = document.activeElement?.closest(WRITING)?.querySelector("[data-status-bar]");
    // On a large screen the panel scrolls by itself, and only the bar is at its top.
    const panel = bar?.closest("[role=region]");
    if (!bar || !panel || getComputedStyle(panel).overflowY !== "visible") return 112;
    return Math.max(112, bar.getBoundingClientRect().bottom + 8);
  },
  bottom: 80,
  left: 0,
  right: 0,
};

/** For a small box with text inside a form. */
const ROOM_IN_FORM = { top: 8, bottom: 8, left: 0, right: 0 };

/**
 * In a list, Tab indents an item and Shift+Tab takes it out. Someone who only passes through with
 * the keyboard must not change the text that way, so Tab first does that after another key, a click
 * or a change. Escape makes the next Tab leave again.
 *
 * In a dialog Escape already closes it, so there Tab always leaves, as in the other fields of a form.
 */
function tabKeys(isInForm: boolean) {
  let leaves = true;
  return {
    focus: (_view: EditorView, { relatedTarget }: FocusEvent) => {
      // From the formatting buttons someone comes back to go on writing.
      leaves = !(relatedTarget as Element | null)?.closest("[data-text-toolbar]");
    },
    click: () => {
      leaves = false;
    },
    /** True keeps the key from the editor, and the browser moves the focus. */
    keydown: (view: EditorView, event: KeyboardEvent) => {
      if (event.key === "Shift") return false;
      if (event.key !== "Tab") {
        leaves = event.key === "Escape";
        return false;
      }
      const isInList = !isInForm && view.state.selection.$from.depth > 1;
      if (isInList && !leaves) return false;
      // On phones and in a zoomed window the buttons only show while someone writes, so they would
      // be gone before Shift+Tab gets to them.
      const toolbar = view.dom.closest(WRITING)?.querySelector<HTMLElement>("[data-text-toolbar]");
      if (event.shiftKey && toolbar && getComputedStyle(toolbar).position === "fixed") {
        event.preventDefault();
        // While the focus moves neither has it, and what is hidden can't get it.
        toolbar.style.display = "flex";
        toolbar.focus();
        toolbar.style.display = "";
      }
      return true;
    },
  };
}

/** Shows `value` without calling onChange, and without a step that Undo could take back. */
function show(editor: Editor, value: string) {
  editor
    .chain()
    .setMeta("addToHistory", false)
    .setContent(parseMarkdown(value), { emitUpdate: false })
    .run();
}

/** A formatted text field that reads and writes Markdown. Null until the browser has it ready. */
export function useTextEditor({
  value,
  onChange,
  ref,
  placeholder = "",
  attributes,
  isInForm = false,
}: {
  value: string;
  onChange: (value: string) => void;
  ref?: React.Ref<TextHandle>;
  placeholder?: string;
  /** For the element with the text. It needs a name for screen readers. */
  attributes: Record<string, string>;
  /** One field of a form in a dialog, and not a page of its own. */
  isInForm?: boolean;
}): Editor | null {
  /** What the editor shows, to tell a change from outside from the student's own typing. */
  const shown = useRef<{ editor: Editor; value: string } | null>(null);
  const wantsFocus = useRef(false);
  const latest = useRef(onChange);

  const [keys] = useState(() => tabKeys(isInForm));

  const editor = useEditor({
    extensions: extensions(placeholder),
    // The server has no DOM. StaticText shows the text until then.
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    // Its rules are in globals.css, so no <style> is added to the page.
    injectCSS: false,
    onUpdate: ({ editor }) => {
      const next = toMarkdown(editor.state.doc);
      shown.current = { editor, value: next };
      latest.current(next);
    },
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        ...(!isInForm && {
          "aria-description": "In a list, Tab indents. Press Escape first to leave the text with Tab.",
        }),
        ...attributes,
      },
      // Leaves room for the bars above and below the text.
      scrollThreshold: isInForm ? ROOM_IN_FORM : ROOM,
      scrollMargin: isInForm ? ROOM_IN_FORM : ROOM,
      handleDOMEvents: keys,
      transformPastedHTML: readPastedHtml,
      // Plain text keeps its empty lines, and Markdown gets its formatting.
      clipboardTextParser: (text, _context, _isPlain, view) =>
        view.state.schema.nodeFromJSON(parseMarkdown(text)).slice(0, undefined, true),
      clipboardTextSerializer: ({ content }) =>
        content.firstChild?.isInline
          ? content.textBetween(0, content.size)
          : toMarkdown(content),
      handleClick: (_view, _position, event) => {
        const link = (event.target as Element).closest?.("a");
        if (!link || !(event.ctrlKey || event.metaKey)) return false;
        window.open(link.href, "_blank", "noopener,noreferrer");
        return true;
      },
    },
  });

  // Before the browser paints, so the text never flashes.
  useLayoutEffect(() => {
    latest.current = onChange;
    if (!editor || (shown.current?.editor === editor && shown.current.value === value)) return;
    show(editor, value);
    shown.current = { editor, value };
  }, [editor, value, onChange]);

  useImperativeHandle(ref, () => ({
    focus: () => {
      if (editor) editor.commands.focus();
      else wantsFocus.current = true;
    },
  }));

  useLayoutEffect(() => {
    if (!editor || !wantsFocus.current) return;
    wantsFocus.current = false;
    editor.commands.focus();
  }, [editor]);

  return editor;
}
