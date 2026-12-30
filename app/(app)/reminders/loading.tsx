import { AppPage } from "@/components/shell/app-page";
import { Skeleton } from "@/components/ui/skeleton";

export default function RemindersLoading() {
  return (
    <AppPage title="Reminders" action={<Skeleton className="h-9 w-20 min-[360px]:w-37 lg:touch:h-11" />}>
      <p role="status" className="sr-only">
        Loading your reminders
      </p>
      <div className="flex max-w-3xl flex-col gap-2 rounded-lg bg-muted p-2">
        <Skeleton className="mx-2 mt-1 h-7 w-32" />
        <Skeleton className="h-40" />
      </div>
    </AppPage>
  );
}
