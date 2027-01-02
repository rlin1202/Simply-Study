import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ListErrorBoundary } from "@/components/editor/load-error";
import { EmptyState } from "@/components/empty-state";
import { FlashcardsArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { KeepPlace } from "@/components/shell/keep-place";
import { Skeleton } from "@/components/ui/skeleton";
import { focusRing } from "@/components/ui/styles";
import { listDecks } from "@/db/queries/flashcards";
import { listQuizzes } from "@/db/queries/quizzes";
import { requireUserId } from "@/lib/auth/session";
import { percentText } from "@/lib/flashcards/attempt";
import { countOf } from "@/lib/flashcards/text";

import { CardGrid, ListSkeleton } from "../card-grid";
import { FlashcardsTabs } from "../flashcards-tabs";
import { NewQuizButton } from "./new-quiz-button";

export const metadata: Metadata = { title: "Quizzes" };

export default function QuizzesPage() {
  return (
    <AppPage
      title="Flashcards"
      action={
        <Suspense fallback={<Skeleton className="h-9 w-28" />}>
          <NewQuiz />
        </Suspense>
      }
    >
      <FlashcardsTabs />
      <ListErrorBoundary what="your quizzes">
        <Suspense fallback={<ListSkeleton label="Loading your quizzes" />}>
          <QuizList />
        </Suspense>
      </ListErrorBoundary>
    </AppPage>
  );
}

const NewQuiz = async () => <NewQuizButton decks={await listDecks(await requireUserId())} />;

async function QuizList() {
  const quizzes = await listQuizzes(await requireUserId());
  if (quizzes.length === 0) {
    return (
      <EmptyState
        icon={FlashcardsArt}
        heading="No quizzes yet"
        guidance="Make one from the cards of a deck, or write your own questions."
      />
    );
  }
  return (
    <section aria-labelledby="quizzes-heading">
      <h2 id="quizzes-heading" className="sr-only">
        Your quizzes
      </h2>
      <KeepPlace />
      <CardGrid>
        {quizzes.map(({ id, title, deckName, questionCount, lastResult }) => (
          <li key={id} className="min-w-0">
            <Link
              href={`/flashcards/quizzes/${id}`}
              className={`flex h-full min-h-24 flex-col justify-between gap-3 rounded-md border border-border bg-card p-4 text-card-foreground hover:border-input ${focusRing}`}
            >
              <h3 dir="auto" className="line-clamp-3 text-base font-bold wrap-anywhere">
                {title}
              </h3>
              <div className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                {deckName && deckName !== title && <p className="wrap-anywhere">From {deckName}</p>}
                <p className="tabular-nums">{countOf(questionCount, "question")}</p>
                {lastResult && (
                  <p className="tabular-nums">
                    Last result: {percentText(lastResult.correctCount, lastResult.questionCount)}
                  </p>
                )}
              </div>
            </Link>
          </li>
        ))}
      </CardGrid>
    </section>
  );
}
