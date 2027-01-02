import { cn } from "cn";

import { StaticText } from "@/components/rich-text/static-text";

/** One side of a card, a question or an answer, with its formatting. A click on a box in a checklist counts for the card. */
export function CardText({ markdown, className }: { markdown: string; className?: string }) {
  return (
    <div className={cn("rich-text min-w-0 [&_input]:pointer-events-none", className)}>
      <StaticText markdown={markdown} />
    </div>
  );
}
