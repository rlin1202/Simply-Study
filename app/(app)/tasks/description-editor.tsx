"use client";

import { useEffect, useImperativeHandle, useRef } from "react";

import { TextArea } from "@/components/rich-text/text-area";
import { TextToolbar } from "@/components/rich-text/text-toolbar";
import { type TextHandle, useTextEditor } from "@/components/rich-text/use-text-editor";

/** Loaded on its own by DescriptionField, so nothing else may import it. */
export function DescriptionEditor({
  value,
  onChange,
  startsWithFocus,
  disabled,
  hasButtons,
  attributes,
  className,
  ref,
}: {
  value: string;
  onChange: (markdown: string) => void;
  /** The student was already waiting in the field. */
  startsWithFocus: boolean;
  disabled: boolean;
  hasButtons: boolean;
  attributes: Record<string, string>;
  /** For the box around the text. */
  className: string;
  ref: React.Ref<TextHandle>;
}) {
  const text = useRef<TextHandle>(null);
  const editor = useTextEditor({ value, onChange, ref: text, attributes, isInForm: true });
  useImperativeHandle(ref, () => ({ focus: () => text.current?.focus() }));

  const wantsFocus = useRef(startsWithFocus);
  useEffect(() => {
    if (wantsFocus.current) text.current?.focus();
    wantsFocus.current = false;
  }, []);

  // A disabled <fieldset> turns off the buttons, but not the text. Without `false` this would count as
  // a change, and write the Markdown anew.
  useEffect(() => editor?.setEditable(!disabled, false), [editor, disabled]);

  return (
    <div className="flex flex-col gap-1">
      {hasButtons && <TextToolbar editor={editor} isInForm />}
      <TextArea editor={editor} value={value} className={className} />
    </div>
  );
}
