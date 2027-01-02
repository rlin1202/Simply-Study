import type { Metadata } from "next";

import { hasOpenAttempt, listResults } from "@/db/queries/quiz-attempts";
import { listQuestions } from "@/db/queries/quizzes";
import { requireProfile } from "@/lib/auth/session";

import { findQuiz, loadQuiz } from "./load-quiz";
import { QuizScreen } from "./quiz-screen";

type Props = PageProps<"/flashcards/quizzes/[quizId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await findQuiz((await params).quizId);
  return { title: found ? found.quiz.title : "Quiz not found" };
}

/** loading.tsx is the Suspense boundary around this page. */
export default async function QuizPage({ params }: Props) {
  const { userId, quiz } = await loadQuiz((await params).quizId);
  const [questions, isStarted, results, { timezone }] = await Promise.all([
    listQuestions(userId, quiz.id),
    hasOpenAttempt(userId, quiz.id),
    listResults(userId, quiz.id),
    requireProfile(),
  ]);
  const time = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: timezone });
  return (
    <QuizScreen
      key={quiz.id}
      quiz={quiz}
      questions={questions}
      isStarted={isStarted}
      results={results.map(({ finishedAt, ...result }) => ({ ...result, when: time.format(finishedAt) }))}
    />
  );
}
