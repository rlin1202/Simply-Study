import type { Metadata } from "next";

import { listTags } from "@/db/queries/tags";
import { listBoardTasks } from "@/db/queries/tasks";
import { requireProfile } from "@/lib/auth/session";

import { Board } from "./board";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage() {
  const { userId, timezone } = await requireProfile();
  const [tasks, tags] = await Promise.all([listBoardTasks(userId), listTags(userId)]);
  return <Board tasks={tasks} tags={tags} timeZone={timezone} />;
}
