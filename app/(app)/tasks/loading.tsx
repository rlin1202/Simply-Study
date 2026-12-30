import { AppPage } from "@/components/shell/app-page";
import { Skeleton } from "@/components/ui/skeleton";
import { COLUMNS } from "@/lib/tasks/board";

export default function TasksLoading() {
  return (
    <AppPage title="Tasks" action={<Skeleton className="h-9 w-28 lg:touch:h-11" />}>
      <p role="status" className="sr-only">
        Loading tasks
      </p>
      <Skeleton className="mb-3 h-9 w-24 touch:h-11" />
      <Skeleton className="mb-3 h-11 md:hidden" />
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map(({ status }) => (
          <div key={status} className="flex flex-col gap-2 rounded-lg bg-muted p-2 not-first:max-md:hidden">
            <Skeleton className="mx-2 mt-1 h-7 w-28" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        ))}
      </div>
    </AppPage>
  );
}
