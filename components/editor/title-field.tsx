"use client";

import { Textarea } from "@/components/ui/textarea";
import { useIsLoaded } from "@/lib/hooks/use-is-loaded";
import { isComposing } from "@/lib/is-composing";
import { MAX_TITLE_LENGTH } from "@/lib/notes/draft";

/**
 * The title at the top of a page of paper. It is a textarea because the text of an <input> can't
 * wrap, but it stays one line of text: Enter goes on to the body.
 */
export function TitleField({
  value,
  onChange,
  onEnter,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  ref?: React.Ref<HTMLTextAreaElement>;
}) {
  const isLoaded = useIsLoaded();
  return (
    <Textarea
      ref={ref}
      rows={1}
      data-on-paper
      aria-label="Title"
      placeholder="Untitled note"
      value={value}
      readOnly={!isLoaded}
      maxLength={MAX_TITLE_LENGTH}
      onKeyDown={(event) => {
        // While a Japanese or Chinese word is being composed, Enter only accepts it.
        if (event.key !== "Enter" || isComposing(event)) return;
        event.preventDefault();
        onEnter();
      }}
      // Pasted text can hold line breaks.
      onChange={(event) => onChange(event.target.value.replace(/\s*[\r\n]+\s*/g, " "))}
      className="min-h-0 shrink-0 resize-none rounded-none border-0 bg-transparent p-0 text-2xl font-extrabold tracking-tight focus-visible:outline-hidden md:text-3xl touch:text-2xl md:touch:text-3xl leading-snug!"
    />
  );
}
