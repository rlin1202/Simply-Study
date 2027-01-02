"use client";

import { CheckIcon, EyeIcon, EyeOffIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useId, useState } from "react";

import { FormError } from "@/components/auth/form-parts";
import { DeleteButton } from "@/components/delete-button";
import { EmptyState } from "@/components/empty-state";
import { FlashcardsArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import type { Question, Quiz } from "@/db/queries/quizzes";
import { LIMITS } from "@/lib/flashcards/limits";
import { countOf } from "@/lib/flashcards/text";
import { excerptOf } from "@/lib/text/markdown";

import { CardText } from "../../card-text";
import { ItemHeader } from "../../item-header";
import { NameDialog } from "../../name-dialog";
import { useItemList } from "../../use-item-list";
import { deleteQuestionAction, deleteQuizAction, renameQuizAction } from "../actions";
import { StartButton } from "../start-button";
import { QuestionDialog } from "./question-dialog";
import { ResultList, type PastResult } from "./result-list";

export function QuizScreen({
  quiz,
  questions,
  isStarted,
  results,
}: {
  quiz: Quiz;
  questions: Question[];
  /** Whether there is an attempt to go on with. */
  isStarted: boolean;
  results: PastResult[];
}) {
  const id = useId();
  const newButton = `${id}-new`;
  const startButton = `${id}-start`;
  const items = useItemList<Question>({
    names: { all: "Quiz", item: "Question" },
    length: questions.length,
    newButton,
    listHref: "/flashcards/quizzes",
    deleteAll: () => deleteQuizAction(quiz.id),
    deleteItem: deleteQuestionAction,
  });
  const { opened, failed } = items;
  // Hidden at first, or the page would give the answers away before the quiz is taken.
  const [showsAnswers, setShowsAnswers] = useState(false);

  return (
    <AppPage title="Flashcards">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <ItemHeader
          back={{ href: "/flashcards/quizzes", name: "All quizzes" }}
          name={quiz.title}
          question="Delete this quiz?"
          explanation={`“${quiz.title}” will be deleted with its questions and results. The cards it was made from stay. This can't be undone.`}
          isDeleting={items.isDeleting}
          error={items.error}
          onRename={() => items.open({ form: "name" })}
          onDelete={items.removeAll}
        />
        <div className="flex flex-wrap gap-2">
          {(questions.length > 0 || isStarted) && (
            <StartButton id={startButton} quizId={quiz.id} label={isStarted ? "Continue quiz" : "Start quiz"} />
          )}
          <Button
            id={newButton}
            variant="outline"
            aria-haspopup="dialog"
            onClick={() => items.open({ form: "item", item: null })}
          >
            <PlusIcon aria-hidden />
            New question
          </Button>
        </div>
        <ResultList quizId={quiz.id} results={results} buttons={[startButton, newButton]} />
        {questions.length === 0 ? (
          <EmptyState
            icon={FlashcardsArt}
            heading="No questions yet"
            guidance="Write the first one with “New question”."
          />
        ) : (
          <Panel role="region" aria-labelledby={`${id}-questions`}>
            <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-2 px-2">
              <h3 id={`${id}-questions`} className="text-sm font-bold tabular-nums">
                {countOf(questions.length, "question")}
              </h3>
              <Button variant="ghost" aria-expanded={showsAnswers} onClick={() => setShowsAnswers(!showsAnswers)}>
                {showsAnswers ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                {showsAnswers ? "Hide answers" : "Show answers"}
              </Button>
            </div>
            <ol className="flex flex-col gap-2">
              {questions.map((question, index) => {
                const name = excerptOf(question.questionMd);
                return (
                  <li key={question.id} className="rounded-md border border-border bg-card p-3">
                    <div className="flex items-start gap-2">
                      <div className="flex min-w-0 flex-1 flex-col gap-2 py-1.5">
                        <p className="text-xs font-medium text-muted-foreground tabular-nums">
                          Question {index + 1}
                        </p>
                        <CardText markdown={question.questionMd} className="text-sm font-bold" />
                        {showsAnswers ? (
                          <Answers question={question} />
                        ) : (
                          <p className="text-xs font-medium text-muted-foreground">
                            {question.kind === "choice"
                              ? countOf(question.options.length, "option")
                              : "You check it yourself"}
                          </p>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-haspopup="dialog"
                        aria-label={`Edit ${name}`}
                        onClick={() => items.open({ form: "item", item: question })}
                      >
                        <PencilIcon aria-hidden />
                      </Button>
                      <DeleteButton
                        id={items.deleteId(question.id)}
                        name={name}
                        question="Delete this question?"
                        explanation={`“${name}” will be deleted from this quiz. Past results keep it. This can't be undone.`}
                        disabled={items.isDeleting}
                        className=""
                        onConfirm={() => items.removeItem(question.id, questions)}
                      />
                    </div>
                    {failed?.id === question.id && <FormError>{failed.error}</FormError>}
                  </li>
                );
              })}
            </ol>
          </Panel>
        )}
      </div>
      {opened?.form === "name" && (
        <NameDialog
          title="Rename quiz"
          description="Its questions and results stay."
          currentName={quiz.title}
          maxLength={LIMITS.quizTitle}
          submitLabel="Save"
          savedMessage="Quiz renamed"
          save={(title) => renameQuizAction(quiz.id, title)}
          onClose={items.close}
          returnFocus={items.returnFocus}
        />
      )}
      {opened?.form === "item" && (
        <QuestionDialog
          quizId={quiz.id}
          question={opened.item}
          onClose={items.close}
          returnFocus={items.returnFocus}
        />
      )}
    </AppPage>
  );
}

/** Every option with a check mark at the correct ones, or the one answer of a question to check alone. */
function Answers({ question: { kind, options } }: { question: Question }) {
  if (kind === "self_check") return <CardText markdown={options[0]?.textMd ?? ""} className="text-sm" />;
  return (
    <ul className="flex flex-col gap-1">
      {options.map(({ textMd, isCorrect }, place) => (
        <li key={place} className="flex items-start gap-2">
          <span className="flex h-6 w-4 shrink-0 items-center text-status-success">
            {isCorrect && <CheckIcon aria-hidden className="size-4" />}
          </span>
          <CardText markdown={textMd} className="text-sm" />
          {isCorrect && <span className="sr-only">(correct)</span>}
        </li>
      ))}
    </ul>
  );
}
