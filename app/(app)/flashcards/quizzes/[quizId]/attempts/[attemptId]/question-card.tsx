"use client";

import { cn } from "cn";
import { LoaderCircleIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { FormError } from "@/components/auth/form-parts";
import { Button } from "@/components/ui/button";
import { focusRing } from "@/components/ui/styles";
import type { GivenAnswer } from "@/db/queries/quiz-attempts";
import { actionError } from "@/lib/action-error";
import type { AttemptQuestion } from "@/lib/flashcards/attempt";
import { showTop } from "@/lib/show-top";

import { ignoreHeldKey } from "../../../../../focus/held-key";
import { CardText } from "../../../../card-text";
import { answerQuestionAction } from "../../../attempt-actions";
import { GradedAnswer, Verdict } from "./graded-answer";

const sameAnswer = (given: GivenAnswer, { chosen, isCorrect }: NonNullable<AttemptQuestion["answer"]>) =>
  "knewIt" in given
    ? given.knewIt === isCorrect
    : given.chosen.toSorted((a, b) => a - b).join() === chosen.join();

/**
 * For the buttons that come in the place of "Show answer". They save an answer that can't be changed,
 * so a held key or the second half of a double click must not press them.
 */
const onePress = (press: () => void) => ({
  onKeyDown: ignoreHeldKey,
  onClick: (event: React.MouseEvent) => event.detail < 2 && press(),
});

/** A question to answer, and after that how it was graded. */
export function QuestionCard({
  attemptId,
  question,
  hasNext,
  onAnswered,
  onNext,
}: {
  attemptId: string;
  question: AttemptQuestion;
  /** Whether another question has no answer yet. */
  hasNext: boolean;
  onAnswered: (question: AttemptQuestion) => void;
  onNext: () => void;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<number[]>([]);
  const [showsAnswer, setShowsAnswer] = useState(false);
  /** With a number, because the same message again would not be read again. */
  const [error, setErrorState] = useState<{ text: string; n: number } | null>(null);
  const setError = (text: string | null) =>
    setErrorState((before) => text === null ? null : { text, n: (before?.n ?? 0) + 1 });
  /** By another tab, or by a first try whose answer got lost. */
  const [wasAnswered, setWasAnswered] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const nextButton = useRef<HTMLButtonElement>(null);
  const knewButton = useRef<HTMLButtonElement>(null);
  /** The verdict or the answer, which the last press has brought. */
  const news = useRef<HTMLDivElement>(null);
  const isChoice = question.kind === "choice";
  const isAnswered = question.answer !== null;

  // The buttons of the next step take the place of the one that was pressed.
  const step = isAnswered ? 2 : showsAnswer ? 1 : 0;
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    (step === 2 ? nextButton : knewButton).current?.focus();
    // The buttons are at the end. With a long text, its start is what matters.
    showTop(news.current);
  }, [step]);

  function send(given: GivenAnswer) {
    if (isSaving) return;
    setErrorState(null);
    startSaving(async () => {
      try {
        const result = await answerQuestionAction(attemptId, question.position, given);
        if (!result.ok) return setError(result.error);
        const { question: graded } = result.data;
        setWasAnswered(graded.answer !== null && !sameAnswer(given, graded.answer));
        onAnswered(graded);
      } catch (reason) {
        setError(actionError(reason, "Your answer wasn't saved. Check your connection and try again."));
      }
    });
  }

  function choose(place: number, isOn: boolean) {
    // What is changed now would not be what was sent. Disabled would lose the keyboard focus.
    if (isSaving) return;
    setErrorState(null);
    if (!question.hasSeveral) setChosen([place]);
    else setChosen((before) => (isOn ? [...before, place] : before.filter((one) => one !== place)));
  }

  const problem = error && (
    <div key={error.n} id={`${id}-error`}>
      <FormError>{error.text}</FormError>
    </div>
  );
  const skip = hasNext && (
    <Button type="button" variant="outline" onClick={() => !isSaving && onNext()}>
      Skip
    </Button>
  );
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
      <div id={`${id}-question`}>
        <CardText markdown={question.questionMd} className="text-lg font-bold" />
      </div>
      {isAnswered ? (
        // The focus goes to the button in here, and a screen reader then reads the verdict first.
        <div role="group" aria-labelledby={`${id}-verdict`} className="flex flex-col gap-4">
          <div ref={news} id={`${id}-verdict`} className="flex scroll-mt-16 flex-col items-start gap-1">
            <Verdict question={question} />
            {wasAnswered && (
              <p className="text-sm text-muted-foreground">You had already answered this, and the first answer counts.</p>
            )}
          </div>
          <GradedAnswer question={question} />
          <Button ref={nextButton} className="self-end" onClick={onNext} onKeyDown={ignoreHeldKey}>
            {hasNext ? "Next question" : "See your result"}
          </Button>
        </div>
      ) : isChoice ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (chosen.length === 0) setError("Choose an answer first.");
            else send({ chosen });
          }}
          className="flex flex-col gap-4"
        >
          <div
            role={question.hasSeveral ? "group" : "radiogroup"}
            aria-labelledby={`${id}-question ${id}-hint`}
            aria-describedby={error ? `${id}-error` : undefined}
            className="flex flex-col gap-2"
          >
            <p id={`${id}-hint`} className="text-sm text-muted-foreground">
              {question.hasSeveral ? "Choose all that apply." : "Choose one."}
            </p>
            {question.options.map((option, place) => (
              <div
                key={place}
                // Like a label. That can't hold a list or a link, and an option can.
                onClick={(event) => {
                  const own = document.getElementById(`${id}-${place}`);
                  if (event.target !== own && !(event.target as Element).closest("a")) own?.click();
                }}
                className={cn(
                  "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-input px-3 py-2.5",
                  // Not with :checked, which a box in the text of an option can be too.
                  chosen.includes(place) && "border-primary bg-accent",
                )}
              >
                <input
                  id={`${id}-${place}`}
                  type={question.hasSeveral ? "checkbox" : "radio"}
                  name={`${id}-option`}
                  aria-labelledby={`${id}-${place}-text`}
                  checked={chosen.includes(place)}
                  onChange={(event) => choose(place, event.target.checked)}
                  aria-disabled={isSaving}
                  className={`mt-0.5 size-5 shrink-0 accent-primary ${focusRing}`}
                />
                <div id={`${id}-${place}-text`} className="min-w-0 flex-1">
                  <CardText markdown={option} className="text-base" />
                </div>
              </div>
            ))}
          </div>
          {problem}
          <div className="flex flex-wrap justify-end gap-2">
            {skip}
            <Button type="submit" aria-busy={isSaving}>
              {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
              Check answer
            </Button>
          </div>
        </form>
      ) : showsAnswer ? (
        <div role="group" aria-labelledby={`${id}-answer`} className="flex flex-col gap-4">
          <div ref={news} id={`${id}-answer`} className="flex scroll-mt-16 flex-col gap-1">
            <p className="text-xs font-bold text-muted-foreground">Answer</p>
            <CardText markdown={question.options[0] ?? ""} className="text-base" />
          </div>
          {problem}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" aria-busy={isSaving} {...onePress(() => send({ knewIt: false }))}>
              I didn&apos;t know it
            </Button>
            <Button ref={knewButton} aria-busy={isSaving} {...onePress(() => send({ knewIt: true }))}>
              I knew it
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Think of the answer, then look at it.</p>
          <div className="flex flex-wrap justify-end gap-2">
            {skip}
            <Button onClick={() => setShowsAnswer(true)}>Show answer</Button>
          </div>
        </>
      )}
    </div>
  );
}
