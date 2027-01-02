import { AppPage } from "@/components/shell/app-page";
import { Skeleton } from "@/components/ui/skeleton";

export default function DeckLoading() {
  return (
    <AppPage title="Flashcards" action={<Skeleton className="h-9 w-28 lg:touch:h-11" />}>
      <p role="status" className="sr-only">
        Loading the deck
      </p>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <Skeleton className="h-9 w-24 touch:h-11" />
        <Skeleton className="h-9 w-64 touch:h-11" />
        <div className="flex flex-col gap-2 rounded-lg bg-muted p-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      </div>
    </AppPage>
  );
}
