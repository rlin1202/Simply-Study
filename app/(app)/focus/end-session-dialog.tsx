import { cn } from "cn";
import { CircleAlertIcon, LoaderCircleIcon, SquareIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { FormDialog } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { focusRing } from "@/components/ui/styles";
import { Textarea } from "@/components/ui/textarea";
import type { ActiveFocusSession } from "@/db/queries/focus";
import { formatTime } from "@/lib/calendar/agenda";
import { AWAY_AFTER_MS } from "@/lib/focus/activity";
import { durationText } from "@/lib/focus/display";
import type { EndSessionInput } from "@/lib/focus/input";
import { MAX_NOTE_LENGTH } from "@/lib/focus/limits";
import { abandonIfStale, closeSession } from "@/lib/focus/transitions";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";

import { useFocusMemory } from "./focus-memory";
import type { ActivityLog } from "./use-activity";
import type { EndProblem } from "./use-focus-session";
import { useNow } from "./use-now";

/** The Ready-to-Resume prompt. Both notes are optional, and closing it keeps the session going. */
export function EndSessionDialog({
  session,
  timeZone,
  activity: { awaySince, setAsking },
  isPending,
  onEnd,
}: {
  session: ActiveFocusSession;
  timeZone: string;
  /** Says if nothing happened on the page of a flowtime session for long. */
  activity: ActivityLog;
  isPending: boolean;
  /** Resolves to what went wrong, or null. */
  onEnd: (input: Omit<EndSessionInput, "scratchpad" | "seen">) => Promise<EndProblem | null>;
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const memory = useFocusMemory();
  const [kept] = useState(() => memory?.endingOf(session.id));
  const [stoppingPoint, setStoppingPoint] = useState(kept?.stoppingPoint ?? "");
  const [nextAction, setNextAction] = useState(kept?.nextAction ?? "");
  useEffect(
    () => memory?.rememberEnding(session.id, { stoppingPoint, nextAction }),
    [memory, session.id, stoppingPoint, nextAction],
  );
  // Decided when the dialog opens, because what is typed in it is an activity too.
  const [away, setAway] = useState<Away | null>(null);
  const [until, setUntil] = useState<Date | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLeaveWarning(stoppingPoint !== "" || nextAction !== "");

  // Next.js hides a page instead of unmounting it, so Back would otherwise leave this open.
  useLayoutEffect(() => () => setIsOpen(false), []);

  const isAsking = isOpen && away !== null;
  useEffect(() => {
    setAsking(isAsking);
    return () => setAsking(false);
  }, [isAsking, setAsking]);

  /** Asks how long the student worked, if nothing happened since `since`. Returns whether it asks. */
  function ask(current: ActiveFocusSession, since: number | null, now: Date): boolean {
    // A break has no work to cut, and after 12 hours the app decides by itself.
    const canAsk = since !== null && current.currentPhase === "work" && !abandonIfStale(current, now);
    const next = canAsk ? { since: new Date(since), now } : null;
    setAway(next);
    setUntil(next?.since ?? null);
    return next !== null;
  }

  function open() {
    const now = new Date();
    ask(session, awaySince(now.getTime()), now);
    setIsOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isPending) return;
    setProblem(null);
    // They can also have gone away with this dialog open.
    const pressedAt = new Date();
    if (!away && ask(session, awaySince(pressedAt.getTime()), pressedAt)) {
      setProblem("You were away for a while. Choose how long you worked, then end the session.");
      return;
    }
    const result = await onEnd({ stoppingPoint, nextAction, until });
    setProblem(result?.text ?? null);
    if (result?.session === undefined) return;
    // The old choice doesn't fit any more. The server knows when something last happened anywhere.
    setAway(null);
    setUntil(null);
    if (result.session?.status !== "running") return;
    const now = new Date();
    const last = result.session.lastActiveAt?.getTime() ?? now.getTime();
    ask(result.session, now.getTime() - last > AWAY_AFTER_MS ? last : null, now);
  }

  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        size="lg"
        aria-haspopup="dialog"
        onClick={open}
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
            {away ? (
              <AwayChoice session={session} timeZone={timeZone} away={away} until={until} onChange={setUntil} isSaving={isPending} />
            ) : (
              <SavedTime session={session} />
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
            {/* At the button, because in a low window the top of the form is out of view. */}
            {problem && (
              <Alert variant="destructive">
                <CircleAlertIcon aria-hidden />
                {problem}
              </Alert>
            )}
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

type Away = { since: Date; now: Date };

/** Only the student knows whether they read on paper or went home. */
function AwayChoice({
  session,
  timeZone,
  away,
  until,
  onChange,
  isSaving,
}: {
  session: ActiveFocusSession;
  /** The same as in the history. */
  timeZone: string;
  away: Away;
  /** Null for the whole time. */
  until: Date | null;
  onChange: (until: Date | null) => void;
  isSaving: boolean;
}) {
  const name = useId();
  const timeOfDay = (time: Date) => formatTime(time, timeZone);
  const options = [
    { until: away.since, label: `Until ${timeOfDay(away.since)}` },
    { until: null, label: `Until now, ${timeOfDay(away.now)}` },
  ];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">How long did you work?</legend>
      <p className="text-sm text-muted-foreground">
        Nothing has happened on this page since {timeOfDay(away.since)}.
      </p>
      {options.map((option) => (
        <label
          key={option.label}
          className="flex min-h-11 items-center gap-3 rounded-lg border border-input px-3 py-2 text-sm has-checked:border-primary has-checked:bg-accent"
        >
          <input
            type="radio"
            name={name}
            checked={until === option.until}
            // Not disabled while saving: that would drop the keyboard focus.
            onChange={() => !isSaving && onChange(option.until)}
            aria-disabled={isSaving}
            className={cn(focusRing, "size-5 shrink-0 accent-primary")}
          />
          <span>
            <span className="block font-bold">{option.label}</span>
            <span className="text-muted-foreground">
              Saves {durationText(closeSession(session, away.now, option.until).actualWorkSeconds)}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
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
