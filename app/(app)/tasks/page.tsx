import type { Metadata } from "next";

import { listTags } from "@/db/queries/tags";
import { listBoardTasks } from "@/db/queries/tasks";
import { requireUserId } from "@/lib/auth/session";

import { Board } from "./board";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage() {
  const userId = await requireUserId();
  const [tasks, tags] = await Promise.all([listBoardTasks(userId), listTags(userId)]);
  return <Board tasks={tasks} tags={tags} />;
}
