import { FileQuestionIcon } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { AppPage } from "@/components/shell/app-page";
import { Button } from "@/components/ui/button";

export default function DeckNotFound() {
  return (
    <AppPage title="Flashcards">
      <EmptyState
        icon={FileQuestionIcon}
        heading="This deck isn't here"
        guidance="It may have been deleted, or the link is wrong."
        action={
          <Button asChild>
            <Link href="/flashcards">All decks</Link>
          </Button>
        }
      />
    </AppPage>
  );
}
