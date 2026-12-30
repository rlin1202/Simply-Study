import type { Metadata } from "next";

import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { dayIn } from "@/lib/journal/day";

import { loadReminders } from "./load";
import { ReminderScreen } from "./reminder-screen";

export const metadata: Metadata = { title: "Reminders" };

export default async function RemindersPage() {
  const { reminders, now, timeZone } = await loadReminders();
  const today = dayIn(timeZone, now);
  return (
    <>
      <RefreshOnNewDay day={today} timeZone={timeZone} />
      <ReminderScreen reminders={reminders} today={today} timeZone={timeZone} />
    </>
  );
}
