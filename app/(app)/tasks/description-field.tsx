"use client";

import { cn } from "cn";
import { useEffect, useId, useImperativeHandle, useRef, useState } from "react";

import { FieldError } from "@/components/field-error";
import { StaticText } from "@/components/rich-text/static-text";
import type { TextHandle } from "@/components/rich-text/use-text-editor";
import { Label } from "@/components/ui/label";
import { fieldClasses, focusRing } from "@/components/ui/styles";
import { Textarea } from "@/components/ui/textarea";

type Editor = typeof import("./description-editor").DescriptionEditor;
/** `hadFocus` is set if the student was already waiting in the field. */
type Loaded = { Editor: Editor | null; hadFocus: boolean };

/** After this the plain field is better than waiting on. */
const TIMEOUT_MS = 6_000;

/** Kept for the next form, which then shows the editor at once. */
let known: Editor | null = null;

/** For the editor and for the text before it. It looks like a Textarea. */
const box = cn(
  fieldClasses,
  "block max-h-60 min-h-20 flex-none overflow-y-auto leading-6 [&_li+li]:mt-1 py-2 in-disabled:cursor-not-allowed in-disabled:opacity-50 has-aria-invalid:border-destructive has-[.ProseMirror:focus-visible]:outline-2 has-[.ProseMirror:focus-visible]:outline-offset-2 has-[.ProseMirror:focus-visible]:outline-ring",
);

const oneLine = "min-h-10 touch:min-h-11";

/**
 * A formatted text in a form, such as the description of a task or a side of a flashcard, with the
 * editor and the buttons from Notes. They load when the first form opens, so the page doesn't carry them. Until then the text can be read but not changed. If they
 * can't load, a plain field takes their place for as long as the form is open, because changing it
 * under someone who writes would move their cursor.
 */
export function DescriptionField({
  label = "Description",
  value,
  onChange,
  error,
  disabled,
  hasButtons = true,
  ref,
}: {
  label?: string;
  value: string;
  onChange: (markdown: string) => void;
  error: string | null;
  disabled: boolean;
  /** Without them it is one line high, for a list of short texts. Typed Markdown still works. */
  hasButtons?: boolean;
  ref: React.Ref<TextHandle>;
}) {
  const id = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(() => known && { Editor: known, hadFocus: false });
  const waiting = useRef<HTMLDivElement>(null);
  const plain = useRef<HTMLTextAreaElement>(null);
  const editor = useRef<TextHandle>(null);

  useEffect(() => {
    if (known) return;
    let isDone = false;
    const show = (Editor: Editor | null) => {
      if (isDone) return;
      isDone = true;
      setLoaded({ Editor, hadFocus: waiting.current !== null && waiting.current === document.activeElement });
    };
    const timer = setTimeout(() => show(null), TIMEOUT_MS);
    import("./description-editor").then(
      ({ DescriptionEditor }) => show((known = DescriptionEditor)),
      () => show(null),
    );
    return () => {
      isDone = true;
      clearTimeout(timer);
    };
  }, []);

  const focus = () => (editor.current ?? plain.current ?? waiting.current)?.focus();
  useImperativeHandle(ref, () => ({ focus }));

  const isPlain = loaded !== null && !loaded.Editor;
  const describedBy = [error && `${id}-error`, isPlain && `${id}-help`].filter(Boolean).join(" ");
  const attributes = {
    id,
    "aria-labelledby": `${id}-label`,
    ...(describedBy && { "aria-describedby": describedBy }),
    ...(error && { "aria-invalid": "true" as const }),
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* A <label> works only for a real form field. This one names the text, and a click leads to it. */}
      <Label asChild>
        <span id={`${id}-label`} onClick={focus} className="self-start">
          {label}
        </span>
      </Label>
      {loaded?.Editor ? (
        <loaded.Editor
          ref={editor}
          value={value}
          onChange={onChange}
          startsWithFocus={loaded.hadFocus}
          disabled={disabled}
          attributes={attributes}
          className={hasButtons ? box : cn(box, oneLine)}
          hasButtons={hasButtons}
        />
      ) : isPlain ? (
        <>
          <Textarea
            ref={plain}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            autoFocus={loaded.hadFocus}
            className={cn("max-h-60", !hasButtons && oneLine)}
            {...attributes}
          />
          <p id={`${id}-help`} className="text-xs text-muted-foreground">
            The formatting buttons didn&apos;t load. You can use Markdown.
          </p>
        </>
      ) : (
        <div className="flex flex-col gap-1">
          {/* As high as the buttons, so that nothing moves when they come. */}
          {hasButtons && <div className="h-9 touch:h-11" />}
          <div
            ref={waiting}
            role="textbox"
            aria-multiline
            aria-readonly
            aria-busy
            tabIndex={0}
            {...attributes}
            className={cn("rich-text", box, !hasButtons && oneLine, focusRing)}
          >
            <StaticText markdown={value} />
          </div>
        </div>
      )}
      {error && <FieldError inputId={id}>{error}</FieldError>}
    </div>
  );
}
