import { notFound } from "next/navigation";
import { cache } from "react";

import { getQuiz, type Quiz } from "@/db/queries/quizzes";
import { requireUserId } from "@/lib/auth/session";
import { idSchema } from "@/lib/flashcards/input";

/** As findDeck. */
export const findQuiz = cache(async (quizId: string): Promise<{ userId: string; quiz: Quiz } | null> => {
  const userId = await requireUserId();
  const id = idSchema.safeParse(quizId);
  const quiz = id.success ? await getQuiz(userId, id.data) : null;
  return quiz && { userId, quiz };
});

export async function loadQuiz(quizId: string) {
  return (await findQuiz(quizId)) ?? notFound();
}
