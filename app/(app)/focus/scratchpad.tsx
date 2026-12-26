import { useId } from "react";

import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { SaveState } from "@/lib/focus/scratchpad-saver";
import { MAX_SCRATCHPAD_LENGTH } from "@/lib/focus/limits";

const STATE_TEXT: Record<SaveState, string> = {
  idle: "",
  saving: "Saving…",
  saved: "Saved",
  retrying: "Not saved yet. Retrying…",
  ended: "Not saved, because this session has ended. Copy your text to keep it.",
};

export function Scratchpad({
  text,
  setText,
  state,
  className,
}: {
  text: string;
  setText: (text: string) => void;
  state: SaveState;
  className?: string;
}) {
  const id = useId();
  return (
    <Card role="region" aria-labelledby={`${id}-heading`} className={className}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-heading`} className="text-lg font-extrabold">
          Scratchpad
        </h2>
        <p role="status" className="text-xs font-medium text-muted-foreground">
          {STATE_TEXT[state]}
        </p>
      </div>
      <Textarea
        aria-labelledby={`${id}-heading`}
        aria-describedby={`${id}-help`}
        value={text}
        maxLength={MAX_SCRATCHPAD_LENGTH}
        onChange={(event) => setText(event.target.value)}
        className="min-h-48 flex-1 text-base leading-6 md:text-base lg:min-h-32"
      />
      <p id={`${id}-help`} className="text-xs font-medium text-muted-foreground">
        Quick thoughts for this session only.
      </p>
    </Card>
  );
}
