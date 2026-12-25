import { AppPage } from "@/components/shell/app-page";
import { Skeleton } from "@/components/ui/skeleton";
import { COLUMNS } from "@/lib/tasks/board";

export default function TasksLoading() {
  return (
    <AppPage title="Tasks" action={<Skeleton className="h-9 w-28 max-md:h-11" />}>
      <p role="status" className="sr-only">
        Loading tasks
      </p>
      <Skeleton className="mb-3 h-11 md:hidden" />
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map(({ status }) => (
          <div key={status} className="flex flex-col gap-3 not-first:max-md:hidden">
            <Skeleton className="h-7 w-28 max-md:hidden" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        ))}
      </div>
    </AppPage>
  );
}
