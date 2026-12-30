import type { Metadata } from "next";

import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { dayIn } from "@/lib/journal/day";

import { loadReminders } from "./load";
import { ReminderScreen } from "./reminder-screen";

export const metadata: Metadata = { title: "Reminders" };

export default async function RemindersPage() {
  const { loaded, timeZone } = await loadReminders();
  const today = dayIn(timeZone, loaded.loadedAt);
  return (
    <>
      <RefreshOnNewDay day={today} timeZone={timeZone} />
      <ReminderScreen loaded={loaded} today={today} timeZone={timeZone} />
    </>
  );
}
