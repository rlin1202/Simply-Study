import type { Metadata } from "next";

import { listArchivedTasks } from "@/db/queries/tasks";
import { requireUserId } from "@/lib/auth/session";

import { ArchivedList } from "./archived-list";

export const metadata: Metadata = { title: "Archived tasks" };

export default async function ArchivedTasksPage() {
  return <ArchivedList tasks={await listArchivedTasks(await requireUserId())} />;
}
