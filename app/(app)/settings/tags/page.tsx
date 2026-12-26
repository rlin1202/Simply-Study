import type { Metadata } from "next";

import { listTagsWithTaskCounts } from "@/db/queries/tags";
import { requireUserId } from "@/lib/auth/session";

import { TagList } from "./tag-list";

export const metadata: Metadata = { title: "Tag settings" };

export default async function TagsPage() {
  return <TagList tags={await listTagsWithTaskCounts(await requireUserId())} />;
}
