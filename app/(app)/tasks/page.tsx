import type { Metadata } from "next";

import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { listTags } from "@/db/queries/tags";
import { listBoardTasks } from "@/db/queries/tasks";
import { requireProfile } from "@/lib/auth/session";
import { dayIn } from "@/lib/journal/day";

import { Board } from "./board";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage() {
  const { userId, timezone } = await requireProfile();
  const [tasks, tags] = await Promise.all([listBoardTasks(userId), listTags(userId)]);
  return (
    <>
      <RefreshOnNewDay day={dayIn(timezone, new Date())} timeZone={timezone} />
      <Board tasks={tasks} tags={tags} timeZone={timezone} />
    </>
  );
}
