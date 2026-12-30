import { CircleAlertIcon, LoaderCircleIcon, SquareIcon } from "lucide-react";
import { useId, useLayoutEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_NOTE_LENGTH } from "@/lib/focus/limits";

/** The Ready-to-Resume prompt. Both notes are optional, and closing it keeps the session going. */
export function EndSessionDialog({
  isPending,
  onEnd,
}: {
  isPending: boolean;
  /** Resolves to what went wrong, or null. */
  onEnd: (notes: { stoppingPoint: string; nextAction: string }) => Promise<string | null>;
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [stoppingPoint, setStoppingPoint] = useState("");
  const [nextAction, setNextAction] = useState("");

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
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" className="max-sm:w-11 max-sm:px-0">
          <SquareIcon aria-hidden />
          <span className="max-sm:sr-only">End session</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>End this session?</DialogTitle>
          <DialogDescription>
            Leave yourself a note, so the next session is easy to start. Both fields are optional.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {problem && (
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden />
              {problem}
            </Alert>
          )}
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
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Keep going
              </Button>
            </DialogClose>
            <Button type="submit" aria-busy={isPending}>
              {isPending && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
              End session
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
