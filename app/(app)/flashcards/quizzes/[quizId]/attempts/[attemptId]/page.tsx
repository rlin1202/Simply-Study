import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getAttempt } from "@/db/queries/quiz-attempts";
import { idSchema } from "@/lib/flashcards/input";

import { findQuiz, loadQuiz } from "../../load-quiz";
import { AttemptScreen } from "./attempt-screen";

type Props = PageProps<"/flashcards/quizzes/[quizId]/attempts/[attemptId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await findQuiz((await params).quizId);
  return { title: found ? `Quiz: ${found.quiz.title}` : "Quiz not found" };
}

/** Takes the quiz while the attempt is open, and shows its result once it is finished. */
export default async function AttemptPage({ params }: Props) {
  const { quizId, attemptId } = await params;
  const { userId, quiz } = await loadQuiz(quizId);
  const id = idSchema.safeParse(attemptId);
  const attempt = id.success ? await getAttempt(userId, quiz.id, id.data) : null;
  if (!attempt) notFound();
  return <AttemptScreen key={attempt.id} quiz={quiz} attempt={attempt} />;
}
