import { Panel } from "@/components/ui/panel";
import type { Attempt } from "@/db/queries/quiz-attempts";
import type { Quiz } from "@/db/queries/quizzes";
import { percentText } from "@/lib/flashcards/attempt";

import { CardText } from "../../../../card-text";
import { StartButton } from "../../../start-button";
import { GradedAnswer, Verdict } from "./graded-answer";

/** The score, and every question with what was chosen and what is right. */
export function AttemptResult({
  quiz,
  attempt: { correctCount, questions },
  back,
  headingRef,
}: {
  quiz: Quiz;
  attempt: Attempt;
  back: React.ReactNode;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const correct = correctCount ?? 0;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="-ml-2 flex min-w-0">{back}</div>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="text-lg font-extrabold tabular-nums outline-none">
            {correct} of {questions.length} right
          </h2>
          <p className="text-sm text-muted-foreground tabular-nums">{percentText(correct, questions.length)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StartButton quizId={quiz.id} label="Take it again" />
        </div>
      </div>
      <Panel role="region" aria-labelledby="answers-heading">
        <h3 id="answers-heading" className="flex min-h-9 items-center px-2 text-sm font-bold">
          Your answers
        </h3>
        <ol className="flex flex-col gap-2">
          {questions.map((question) => (
            <li
              key={question.position}
              className="flex flex-col items-start gap-3 rounded-md border border-border bg-card p-3 sm:p-4 [&>ul]:w-full"
            >
              <Verdict question={question} />
              <CardText markdown={question.questionMd} className="text-base font-bold" />
              <GradedAnswer question={question} />
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
