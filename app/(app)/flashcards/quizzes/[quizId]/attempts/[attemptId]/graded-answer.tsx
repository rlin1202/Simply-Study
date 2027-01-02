import { CheckIcon, XIcon } from "lucide-react";
import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import type { AttemptQuestion } from "@/lib/flashcards/attempt";

import { CardText } from "../../../../card-text";

/** Whether the answer was right, in words and with an icon. */
export function Verdict({ question: { answer, kind } }: { question: AttemptQuestion }) {
  const isRight = answer?.isCorrect ?? false;
  const words =
    answer === null
      ? "Not answered"
      : kind === "self_check"
        ? isRight ? "You knew it" : "You didn't know it"
        : isRight ? "Correct" : "Not correct";
  return (
    <Badge variant={isRight ? "success" : answer ? "danger" : "neutral"}>
      {isRight ? <CheckIcon aria-hidden /> : answer && <XIcon aria-hidden />}
      {words}
    </Badge>
  );
}

/** The options with the right ones marked and what the student chose, or the one answer. */
export function GradedAnswer({ question }: { question: AttemptQuestion }) {
  const { kind, options, answer, correct } = question;
  if (kind === "self_check") return <CardText markdown={options[0] ?? ""} className="text-base" />;
  return (
    <ul className="flex flex-col gap-2">
      {options.map((option, place) => {
        const isRight = correct?.includes(place) ?? false;
        const isChosen = answer?.chosen.includes(place) ?? false;
        const note = [isRight && "Right answer", isChosen && "Your choice"].filter(Boolean).join(" · ");
        return (
          <li
            key={place}
            className={cn(
              "flex items-start gap-3 rounded-md border border-border px-3 py-2",
              isRight && "border-status-success bg-status-success-bg",
              isChosen && !isRight && "border-status-danger bg-status-danger-bg",
            )}
          >
            <span className="flex h-6 w-4 shrink-0 items-center">
              {isRight && <CheckIcon aria-hidden className="size-4 text-status-success" />}
              {isChosen && !isRight && <XIcon aria-hidden className="size-4 text-status-danger" />}
            </span>
            <div className="min-w-0 flex-1">
              <CardText markdown={option} className="text-base text-foreground" />
              {note && <p className="text-xs font-bold text-foreground">{note}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
