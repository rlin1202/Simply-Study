import type { Metadata } from "next";

import { AppPage } from "@/components/shell/app-page";
import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { getActiveFocusSession } from "@/db/queries/focus";
import { listFocusHistory } from "@/db/queries/focus-history";
import { requireProfile } from "@/lib/auth/session";
import { daySchema } from "@/lib/calendar/input";
import { weekOf } from "@/lib/focus/history";
import { dayIn } from "@/lib/journal/day";

import { FocusTabs } from "../focus-tabs";
import { HistoryScreen } from "./history-screen";

export const metadata: Metadata = { title: "Focus history" };

export default async function HistoryPage({ searchParams }: PageProps<"/focus/history">) {
  const [{ userId, timezone }, { week: asked }] = await Promise.all([requireProfile(), searchParams]);
  const now = new Date();
  const today = dayIn(timezone, now);
  // A made-up address shows this week instead of an error.
  const week = weekOf(daySchema.catch(today).parse(asked), today);
  // First, because this is what ends a session that was forgotten yesterday.
  const open = await getActiveFocusSession(userId, now);
  const history = await listFocusHistory(userId, week, timezone);
  return (
    <AppPage title="Focus">
      <RefreshOnNewDay day={today} timeZone={timezone} />
      <FocusTabs />
      <HistoryScreen
        {...history}
        week={week}
        today={today}
        timeZone={timezone}
        isSessionOpen={open !== null}
      />
    </AppPage>
  );
}
