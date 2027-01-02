"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useTransition } from "react";

import { FormError } from "@/components/auth/form-parts";
import { BackLink } from "@/components/editor/back-link";
import { AppPage } from "@/components/shell/app-page";
import { Button } from "@/components/ui/button";
import type { Attempt } from "@/db/queries/quiz-attempts";
import type { Quiz } from "@/db/queries/quizzes";
import { actionError } from "@/lib/action-error";
import { nextOpen, type AttemptQuestion } from "@/lib/flashcards/attempt";

import { finishAttemptAction } from "../../../attempt-actions";
import { AttemptResult } from "./attempt-result";
import { QuestionCard } from "./question-card";

/**
 * One question at a time. Every answer is saved and graded at once, so leaving in the middle loses
 * nothing. After the last one, the student still sees how it was graded before the result opens.
 */
export function AttemptScreen({ quiz, attempt }: { quiz: Quiz; attempt: Attempt }) {
  const router = useRouter();
  /** Answers since the page was loaded. The server sends the page again only at the end. */
  const [answered, setAnswered] = useState<AttemptQuestion[]>([]);
  const questions = attempt.questions.map(
    (question) => (question.answer ? question : answered.find(({ position }) => position === question.position) ?? question),
  );
  const [position, setPosition] = useState(() => nextOpen(questions, -1) ?? 0);
  const question = questions[position];
  /**
   * The result waits until the student has read how the last answer was graded. Without an answer in
   * front of them there is nothing to read, as when another tab has finished the quiz.
   */
  const [wantsResult, setWantsResult] = useState(attempt.finishedAt !== null);
  const isResult = attempt.finishedAt !== null && (wantsResult || !question.answer);
  const [error, setError] = useState<string | null>(null);
  const [isFinishing, startFinishing] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const back = <BackLink href={`/flashcards/quizzes/${quiz.id}`} name={quiz.title} />;

  // The next question or the result takes the place of the button that was pressed.
  const shown = isResult ? "result" : position;
  const lastShown = useRef(shown);
  useEffect(() => {
    if (lastShown.current !== shown) heading.current?.focus();
    lastShown.current = shown;
  }, [shown]);

  // Next.js keeps a page that you leave, and a finished quiz is its result from then on.
  const leave = useEffectEvent(() => {
    if (attempt.finishedAt !== null) setWantsResult(true);
  });
  useLayoutEffect(() => () => leave(), []);

  if (isResult) {
    return (
      <AppPage title="Flashcards">
        <AttemptResult quiz={quiz} attempt={attempt} back={back} headingRef={heading} />
      </AppPage>
    );
  }

  const next = nextOpen(questions, position);
  const answeredCount = questions.filter(({ answer }) => answer).length;

  function goOn() {
    setError(null);
    if (next !== null) return setPosition(next);
    setWantsResult(true);
    // The result came with the last answer. If it got lost, this fetches it.
    if (attempt.finishedAt === null) router.refresh();
  }
  function finish() {
    if (isFinishing) return;
    setError(null);
    startFinishing(async () => {
      try {
        const result = await finishAttemptAction(attempt.id);
        if (!result.ok) return setError(result.error);
        setWantsResult(true);
      } catch (reason) {
        setError(actionError(reason, "The quiz didn't end. Check your connection and try again."));
      }
    });
  }

  return (
    <AppPage title="Flashcards">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <div className="-ml-2 flex min-w-0">{back}</div>
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h2 ref={heading} tabIndex={-1} className="text-sm font-bold tabular-nums outline-none">
            Question {position + 1} of {questions.length}
          </h2>
          <p className="text-sm text-muted-foreground tabular-nums">{answeredCount} answered</p>
        </div>
        <QuestionCard
          key={position}
          attemptId={attempt.id}
          question={question}
          hasNext={next !== null}
          onAnswered={(graded) => {
            setError(null);
            setAnswered((before) => [...before, graded]);
          }}
          onNext={goOn}
        />
        {(next !== null || !question.answer) && (
          <div className="flex flex-col items-start gap-2">
            <Button variant="ghost" className="-ml-4" aria-busy={isFinishing} onClick={finish}>
              Finish now
            </Button>
            <FormError>{error}</FormError>
          </div>
        )}
      </div>
    </AppPage>
  );
}
