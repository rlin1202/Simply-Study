import type { Metadata } from "next";
import { Suspense } from "react";

import { AppPage } from "@/components/shell/app-page";
import {
  getActiveFocusSession,
  getReadyToResumeNote,
  listFocusTaskOptions,
} from "@/db/queries/focus";
import { requireUserId } from "@/lib/auth/session";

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
  const userId = await requireUserId();
  const [session, note] = await Promise.all([
    getActiveFocusSession(userId),
    getReadyToResumeNote(userId),
  ]);
  const taskOptions = await listFocusTaskOptions(userId, session?.taskId);
  return <FocusScreen initialSession={session} initialNote={note} taskOptions={taskOptions} />;
}
