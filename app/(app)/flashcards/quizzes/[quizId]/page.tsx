import type { Metadata } from "next";

import { listQuestions } from "@/db/queries/quizzes";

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
  return <QuizScreen key={quiz.id} quiz={quiz} questions={await listQuestions(userId, quiz.id)} />;
}
