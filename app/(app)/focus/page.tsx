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
import { defaultLengths } from "@/lib/focus/lengths";
import { toNoteOptions } from "@/lib/focus/note-options";
import { buildWeek } from "@/lib/focus/week";
import { homeRange } from "@/lib/home/agenda";
import { partOfDay } from "@/lib/home/greeting";
import { dayIn } from "@/lib/journal/day";

import { FocusScreen } from "./focus-screen";
import { FocusSkeleton } from "./focus-skeleton";
import { FocusTabs } from "./focus-tabs";

export const metadata: Metadata = { title: "Focus" };

export default function FocusPage() {
  return (
    <AppPage title="Focus">
      <FocusTabs />
      <Suspense fallback={<FocusSkeleton />}>
        <FocusContent />
      </Suspense>
    </AppPage>
  );
}

async function FocusContent() {
  const profile = await requireProfile();
  const { userId, timezone } = profile;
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
        loadedAt={now.getTime()}
        taskOptions={taskOptions}
        noteOptions={toNoteOptions(notes)}
        time={partOfDay(now, timezone)}
        timeZone={timezone}
        week={buildWeek(dueTasks, now, timezone)}
        lengths={defaultLengths(profile)}
      />
    </>
  );
}
