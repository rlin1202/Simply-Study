import { ChevronDownIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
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
}: {
  text: string;
  setText: (text: string) => void;
  state: SaveState;
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(true);
  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-heading`}>
          <Button
            variant="ghost"
            aria-expanded={isOpen}
            aria-controls={`${id}-panel`}
            onClick={() => setIsOpen((open) => !open)}
            className="px-2 text-lg font-semibold"
          >
            <ChevronDownIcon aria-hidden className={isOpen ? "" : "-rotate-90"} />
            Scratchpad
          </Button>
        </h2>
        <p role="status" className="text-xs font-medium text-muted-foreground">
          {STATE_TEXT[state]}
        </p>
      </div>
      <div id={`${id}-panel`} hidden={!isOpen}>
        <Textarea
          aria-labelledby={`${id}-heading`}
          value={text}
          maxLength={MAX_SCRATCHPAD_LENGTH}
          onChange={(event) => setText(event.target.value)}
          className="min-h-48 max-w-[68ch] text-base leading-6 md:text-base"
        />
      </div>
    </section>
  );
}
