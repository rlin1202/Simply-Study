import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { useEditor } from "@tiptap/react";
import { useImperativeHandle, useLayoutEffect, useRef } from "react";

import { isList, parseMarkdown, writeBlock } from "@/lib/rich-text/markdown";
import type { Block } from "@/lib/rich-text/types";

import { extensions } from "./extensions";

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
}: {
  value: string;
  onChange: (value: string) => void;
  ref?: React.Ref<TextHandle>;
  placeholder?: string;
  /** For the element with the text. It needs a name for screen readers. */
  attributes: Record<string, string>;
}): Editor | null {
  /** What the editor shows, to tell a change from outside from the student's own typing. */
  const shown = useRef<{ editor: Editor; value: string } | null>(null);
  const wantsFocus = useRef(false);
  const latest = useRef(onChange);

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
      attributes: { role: "textbox", "aria-multiline": "true", ...attributes },
      // Leaves room for the bars above and below the text.
      scrollThreshold: { top: 112, bottom: 80, left: 0, right: 0 },
      scrollMargin: { top: 112, bottom: 80, left: 0, right: 0 },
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
