import { FileQuestionIcon } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

export default function EntryNotFound() {
  return (
    <EmptyState
      icon={FileQuestionIcon}
      heading="This entry isn't here"
      guidance="It may have been deleted, or the link is wrong."
      action={
        <Button asChild>
          <Link href="/journal">All entries</Link>
        </Button>
      }
    />
  );
}
