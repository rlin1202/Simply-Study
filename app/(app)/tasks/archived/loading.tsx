import { AppPage } from "@/components/shell/app-page";
import { Skeleton } from "@/components/ui/skeleton";

export default function ArchivedTasksLoading() {
  return (
    <AppPage title="Archived tasks">
      <p role="status" className="sr-only">
        Loading archived tasks
      </p>
      <Skeleton className="mb-3 h-9 w-36 max-md:h-11" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    </AppPage>
  );
}
