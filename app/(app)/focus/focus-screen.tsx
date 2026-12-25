"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { Alert } from "@/components/ui/alert";
import type {
  ActiveFocusSession,
  FocusTaskOption,
  ReadyToResumeNote,
} from "@/db/queries/focus";
import { announcement, type TimerEvent } from "@/lib/focus/display";
import { getPhaseTiming } from "@/lib/focus/timer";

import { SessionPanel } from "./session-panel";
import { StartForm } from "./start-form";
import { useFocusSession } from "./use-focus-session";
import { useNow } from "./use-now";

export function FocusScreen({
  initialSession,
  initialNote,
  taskOptions,
}: {
  initialSession: ActiveFocusSession | null;
  initialNote: ReadyToResumeNote | null;
  taskOptions: FocusTaskOption[];
}) {
  const focus = useFocusSession(initialSession, initialNote);
  const { session, error } = focus;

  // Starting or ending replaces the whole panel, including the button that had keyboard focus.
  const panel = useRef<HTMLDivElement>(null);
  const shownSessionId = useRef(session?.id);
  useEffect(() => {
    if (shownSessionId.current === session?.id) return;
    shownSessionId.current = session?.id;
    panel.current?.focus({ preventScroll: true });
    // The new panel has a different height, so show it from its top.
    panel.current?.scrollIntoView({ block: "start" });
  }, [session?.id]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {/* Always present, because screen readers ignore the first text of a new live region. */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {session && focus.event && <Announcement session={session} event={focus.event} />}
      </p>
      {error && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          {error}
        </Alert>
      )}
      <div
        ref={panel}
        tabIndex={-1}
        role="group"
        aria-label={session ? "Focus session" : "New focus session"}
        className="flex scroll-mt-16 flex-col gap-6 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {session ? (
          <SessionPanel key={session.id} session={session} focus={focus} taskOptions={taskOptions} />
        ) : (
          <StartForm
            note={focus.note}
            taskOptions={taskOptions}
            isPending={focus.isPending}
            onStart={focus.start}
          />
        )}
      </div>
    </div>
  );
}

function Announcement({ session, event }: { session: ActiveFocusSession; event: TimerEvent }) {
  const now = useNow();
  if (!now) return null;
  return announcement(event, getPhaseTiming(session, now).remainingMs ?? 0);
}
