"use client";

import { CircleAlertIcon, NotebookPenIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import type {
  ActiveFocusSession,
  FocusTaskOption,
  ReadyToResumeNote,
} from "@/db/queries/focus";
import { announcement, type TimerEvent } from "@/lib/focus/display";
import type { FocusLengths } from "@/lib/focus/lengths";
import type { FocusNoteOption } from "@/lib/focus/note-options";
import { rememberSession } from "@/lib/focus/session-hint";
import { getPhaseTiming } from "@/lib/focus/timer";
import type { WeekGroup } from "@/lib/focus/week";
import type { PartOfDay } from "@/lib/home/greeting";

import { writeAboutSessionAction } from "../journal/actions";
import { SessionPanel } from "./session-panel";
import { StartForm } from "./start-form";
import { useFocusSession } from "./use-focus-session";
import { useNow } from "./use-now";

export function FocusScreen({
  initialSession,
  initialNote,
  loadedAt,
  taskOptions,
  noteOptions,
  time,
  timeZone,
  week,
  lengths,
}: {
  initialSession: ActiveFocusSession | null;
  initialNote: ReadyToResumeNote | null;
  /** When the server read the note. */
  loadedAt: number;
  taskOptions: FocusTaskOption[];
  noteOptions: FocusNoteOption[];
  time: PartOfDay;
  /** The student's, which can differ from the one of the device. */
  timeZone: string;
  week: WeekGroup[];
  lengths: FocusLengths;
}) {
  const focus = useFocusSession(initialSession, initialNote, loadedAt);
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

  useEffect(() => rememberSession(session !== null), [session]);

  const alert = error && (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      {error}
    </Alert>
  );
  return (
    <div className="flex flex-1 flex-col">
      {/* Always present, because screen readers ignore the first text of a new live region. */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {session && focus.event && <Announcement session={session} event={focus.event} />}
      </p>
      <div
        ref={panel}
        tabIndex={-1}
        role="group"
        aria-label={session ? "Focus session" : "New focus session"}
        className="flex flex-1 scroll-mt-16 flex-col focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {session ? (
          <SessionPanel
            key={session.id}
            session={session}
            focus={focus}
            alert={alert}
            taskOptions={taskOptions}
            noteOptions={noteOptions}
            time={time}
            timeZone={timeZone}
            week={week}
          />
        ) : (
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
            {!focus.isStarting && alert}
            {focus.endedId && (
              <Card className="flex-row flex-wrap items-center justify-between">
                <p className="font-bold">Your session is saved.</p>
                <CreateButton
                  action={() => writeAboutSessionAction(focus.endedId!)}
                  label="Write about this session"
                  icon={NotebookPenIcon}
                  variant="outline"
                />
              </Card>
            )}
            <StartForm
              problem={focus.isStarting && alert}
              note={focus.note}
              taskOptions={taskOptions}
              noteOptions={noteOptions}
              week={week}
              lengths={lengths}
              isPending={focus.isPending}
              onStart={focus.start}
            />
          </div>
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
