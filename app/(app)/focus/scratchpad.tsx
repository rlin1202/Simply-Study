import { useId } from "react";

import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { SaveState } from "@/lib/focus/scratchpad-saver";
import { MAX_SCRATCHPAD_LENGTH } from "@/lib/focus/limits";
import { useIsLoaded } from "@/lib/hooks/use-is-loaded";

const STATE_TEXT: Record<SaveState, string> = {
  idle: "",
  saving: "Saving…",
  saved: "Saved",
  retrying: "Not saved yet. Retrying…",
  "signed-out": "Not saved, because you're signed out. Sign in in another tab to save it.",
  "app-updated": "Not saved, because the app was updated. Copy your text, then reload the page.",
  "too-long": "Not saved, because the text is too long. Shorten it to save it.",
  ended: "Not saved, because this session has ended. Copy your text to keep it.",
};

export function Scratchpad({
  text,
  setText,
  state,
  isRestored,
  className,
}: {
  text: string;
  setText: (text: string) => void;
  state: SaveState;
  /** Whether it holds text that this browser kept, because it had not been saved. */
  isRestored: boolean;
  className?: string;
}) {
  const id = useId();
  const isLoaded = useIsLoaded();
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
        readOnly={!isLoaded}
        maxLength={MAX_SCRATCHPAD_LENGTH}
        onChange={(event) => setText(event.target.value)}
        className="min-h-48 flex-1 text-base leading-6 md:text-base lg:min-h-32"
      />
      <p id={`${id}-help`} className="text-xs font-medium text-muted-foreground">
        {isRestored
          ? "With the text that wasn't saved last time."
          : "Quick thoughts for this session only."}
      </p>
    </Card>
  );
}
