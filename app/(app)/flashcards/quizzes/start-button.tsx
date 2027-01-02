"use client";

import { LoaderCircleIcon, PlayIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { actionError } from "@/lib/action-error";
import { useBackgroundAction } from "@/lib/hooks/use-background-action";
import { useIsOpen } from "@/lib/hooks/use-is-open";

import { startAttemptAction } from "./attempt-actions";

/** Opens the quiz to take it. `label` is "Start quiz" or what fits the page. */
export function StartButton({
  quizId,
  label,
  id,
}: {
  quizId: string;
  label: string;
  id?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const isOpen = useIsOpen();
  const [isStarting, startStarting] = useBackgroundAction();
  // Next.js keeps a page that you leave, and an old error would still be there.
  useLayoutEffect(() => () => setError(null), []);

  function start() {
    if (isStarting) return;
    setError(null);
    const refuse = (problem: string) => {
      if (isOpen()) setError(problem);
      // The student has left, so the message goes where it can be seen.
      else toast.error(problem);
    };
    startStarting(async () => {
      try {
        const result = await startAttemptAction(quizId);
        if (!result.ok) return refuse(result.error);
        // A student who has gone to another page meanwhile stays there.
        if (isOpen()) router.push(`/flashcards/quizzes/${quizId}/attempts/${result.data.attemptId}`);
      } catch (reason) {
        refuse(actionError(reason, "The quiz didn't start. Check your connection and try again."));
      }
    });
  }

  return (
    <>
      <Button id={id} aria-busy={isStarting} onClick={start}>
        {isStarting ? (
          <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
        ) : (
          <PlayIcon aria-hidden />
        )}
        {label}
      </Button>
      {error && (
        <p role="alert" className="order-last basis-full text-sm text-status-danger">
          {error}
        </p>
      )}
    </>
  );
}
