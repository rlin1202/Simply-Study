import type { Metadata } from "next";
import { Suspense } from "react";

import { AppPage } from "@/components/shell/app-page";
import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { listOpenTasksDueBy } from "@/db/queries/calendar";
import {
  getActiveFocusSession,
  getReadyToResumeNote,
  listFocusTaskOptions,
} from "@/db/queries/focus";
import { listNotes } from "@/db/queries/notes";
import { requireProfile } from "@/lib/auth/session";
import { toNoteOptions } from "@/lib/focus/note-options";
import { buildWeek } from "@/lib/focus/week";
import { homeRange } from "@/lib/home/agenda";
import { partOfDay } from "@/lib/home/greeting";
import { dayIn } from "@/lib/journal/day";

import { FocusScreen } from "./focus-screen";
import { FocusSkeleton } from "./focus-skeleton";

export const metadata: Metadata = { title: "Focus" };

export default function FocusPage() {
  return (
    <AppPage title="Focus">
      <Suspense fallback={<FocusSkeleton />}>
        <FocusContent />
      </Suspense>
    </AppPage>
  );
}

async function FocusContent() {
  const { userId, timezone } = await requireProfile();
  const now = new Date();
  const today = dayIn(timezone, now);
  const [session, note, notes, dueTasks] = await Promise.all([
    getActiveFocusSession(userId, now),
    getReadyToResumeNote(userId),
    listNotes(userId),
    listOpenTasksDueBy(userId, homeRange(today).to, timezone),
  ]);
  const taskOptions = await listFocusTaskOptions(userId, session?.taskId);
  return (
    <>
      <RefreshOnNewDay day={today} timeZone={timezone} />
      <FocusScreen
        initialSession={session}
        initialNote={note}
        taskOptions={taskOptions}
        noteOptions={toNoteOptions(notes)}
        time={partOfDay(now, timezone)}
        week={buildWeek(dueTasks, now, timezone)}
      />
    </>
  );
}
