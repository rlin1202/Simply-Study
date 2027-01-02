"use client";

import Link from "next/link";
import { useId, useRef } from "react";

import { FormError } from "@/components/auth/form-parts";
import { DeleteButton } from "@/components/delete-button";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { focusRing } from "@/components/ui/styles";
import { percentText } from "@/lib/flashcards/attempt";
import { useShowAll } from "@/lib/hooks/use-show-all";

import { useRemoveItem } from "../../use-remove-item";
import { deleteAttemptAction } from "../attempt-actions";

/** A finished attempt. `when` is a text in the student's timezone. */
export type PastResult = { id: string; when: string; correctCount: number; questionCount: number };

/** The questions are what the page is for, so older results don't push them down. */
const SHOWN = 5;

/** The results of a quiz, the newest first. `buttons` get the focus when there is no other result left to take it. */
export function ResultList({
  quizId,
  results,
  buttons,
}: {
  quizId: string;
  results: PastResult[];
  buttons: string[];
}) {
  const id = useId();
  const { failed, isRemoving, removeItem, deleteId } = useRemoveItem({
    name: "Result",
    length: results.length,
    buttons,
    deleteItem: deleteAttemptAction,
  });
  const list = useRef<HTMLUListElement>(null);
  const [showsAll, showAll] = useShowAll(() => list.current?.children[SHOWN]?.querySelector("a")?.focus());
  if (results.length === 0) return null;

  const shown = showsAll ? results : results.slice(0, SHOWN);
  return (
    <Panel role="region" aria-labelledby={`${id}-results`}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-2 px-2">
        <h3 id={`${id}-results`} className="text-sm font-bold">
          Your results
        </h3>
        {shown.length < results.length && (
          <span className="flex items-center text-xs font-medium text-muted-foreground tabular-nums">
            Newest {SHOWN} shown
            <Button variant="ghost" onClick={showAll}>
              Show all
            </Button>
          </span>
        )}
      </div>
      <ul ref={list} className="flex flex-col gap-2">
        {shown.map(({ id: resultId, when, correctCount, questionCount }) => {
          const score = `${correctCount} of ${questionCount} right`;
          return (
            <li key={resultId} className="rounded-md border border-border bg-card p-1">
              <div className="flex items-center gap-1">
                <Link
                  href={`/flashcards/quizzes/${quizId}/attempts/${resultId}`}
                  className={`flex min-h-11 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 rounded-sm px-2 py-1 tabular-nums hover:bg-accent hover:text-accent-foreground ${focusRing}`}
                >
                  <span className="text-sm font-bold">
                    {score} ({percentText(correctCount, questionCount)})
                  </span>{" "}
                  <span className="text-xs font-medium text-muted-foreground">{when}</span>
                </Link>
                <DeleteButton
                  id={deleteId(resultId)}
                  name={`the result from ${when}, ${score}`}
                  question="Delete this result?"
                  explanation={`“${score}” from ${when} will be deleted with its answers. The quiz stays. This can't be undone.`}
                  disabled={isRemoving}
                  className=""
                  onConfirm={() => removeItem(resultId, results)}
                />
              </div>
              {failed?.id === resultId && <FormError>{failed.error}</FormError>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
