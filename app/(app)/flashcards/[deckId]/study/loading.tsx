import { AppPage } from "@/components/shell/app-page";
import { Skeleton } from "@/components/ui/skeleton";

export default function StudyLoading() {
  return (
    <AppPage title="Flashcards">
      <p role="status" className="sr-only">
        Loading the cards
      </p>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <Skeleton className="h-9 w-40 touch:h-11" />
        <Skeleton className="h-9 touch:h-11" />
        <Skeleton className="h-72 rounded-lg" />
        <Skeleton className="h-9 touch:h-11" />
      </div>
    </AppPage>
  );
}
