import { CircleAlertIcon, LoaderCircleIcon, SquareIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { FormDialog } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActiveFocusSession } from "@/db/queries/focus";
import { MAX_NOTE_LENGTH } from "@/lib/focus/limits";
import { closeSession } from "@/lib/focus/transitions";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";

import { useNow } from "./use-now";

/** The Ready-to-Resume prompt. Both notes are optional, and closing it keeps the session going. */
export function EndSessionDialog({
  session,
  isPending,
  onEnd,
}: {
  session: ActiveFocusSession;
  isPending: boolean;
  /** Resolves to what went wrong, or null. */
  onEnd: (notes: { stoppingPoint: string; nextAction: string }) => Promise<string | null>;
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [stoppingPoint, setStoppingPoint] = useState("");
  const [nextAction, setNextAction] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  useLeaveWarning(stoppingPoint !== "" || nextAction !== "");

  // Next.js hides a page instead of unmounting it, so Back would otherwise leave this open.
  useLayoutEffect(() => () => setIsOpen(false), []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isPending) return;
    setProblem(null);
    setProblem(await onEnd({ stoppingPoint, nextAction }));
  }

  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        size="lg"
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        <SquareIcon aria-hidden />
        End session
      </Button>
      {isOpen && (
        <FormDialog
          title="End this session?"
          description="Leave yourself a note, so the next session is easy to start. Both fields are optional."
          // Closing loses nothing: the text is still here when the dialog opens again.
          isDirty={false}
          onClose={() => setIsOpen(false)}
          returnFocus={() => trigger.current?.focus()}
        >
          <form onSubmit={submit} className="flex flex-col gap-4">
            {problem && (
              <Alert variant="destructive">
                <CircleAlertIcon aria-hidden />
                {problem}
              </Alert>
            )}
            <SavedTime session={session} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-stopped`}>Where I stopped</Label>
              <Textarea
                id={`${id}-stopped`}
                value={stoppingPoint}
                maxLength={MAX_NOTE_LENGTH}
                onChange={(event) => setStoppingPoint(event.target.value)}
                // What is typed now would be lost when the dialog closes. Disabled would lose the focus.
                readOnly={isPending}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-next`}>First step next time</Label>
              <Textarea
                id={`${id}-next`}
                value={nextAction}
                maxLength={MAX_NOTE_LENGTH}
                onChange={(event) => setNextAction(event.target.value)}
                readOnly={isPending}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
                Keep going
              </Button>
              <Button type="submit" aria-busy={isPending}>
                {isPending && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
                End session
              </Button>
            </DialogFooter>
          </form>
        </FormDialog>
      )}
    </>
  );
}

/** What the history will show. It uses the server's own rule, so the two can't disagree. */
function SavedTime({ session }: { session: ActiveFocusSession }) {
  const now = useNow();
  if (!now) return null;
  const minutes = (seconds: number) => Math.floor(seconds / 60);
  const total = closeSession(session, now).actualWorkSeconds;
  const fromThisPhase = minutes(total - session.actualWorkSeconds);
  return (
    <p className="text-sm text-muted-foreground tabular-nums">
      {minutes(total)} min of work will be saved
      {fromThisPhase > 0 && session.actualWorkSeconds >= 60 && `, with the ${fromThisPhase} min of this phase`}.
    </p>
  );
}
