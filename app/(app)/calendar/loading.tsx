import { AppPage } from "@/components/shell/app-page";
import { Skeleton } from "@/components/ui/skeleton";

export default function CalendarLoading() {
  return (
    <AppPage title="Calendar" action={
        <div className="flex gap-2">
          <Skeleton className="h-9 w-9 sm:w-25 lg:touch:h-11" />
          <Skeleton className="h-9 w-20 min-[360px]:w-31 lg:touch:h-11" />
        </div>
      }>
      <p role="status" className="sr-only">
        Loading your calendar
      </p>
      <div className="grid items-start gap-6 min-[1440px]:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-9 md:hidden touch:h-13" />
          <Skeleton className="h-9 touch:h-11" />
          <Skeleton className="h-80 md:h-[540px]" />
        </div>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2 rounded-lg bg-muted p-2">
            <Skeleton className="mx-2 mt-1 h-7 w-40" />
            <Skeleton className="h-24" />
          </div>
          <div className="flex flex-col gap-2 rounded-lg bg-muted p-2">
            <Skeleton className="mx-2 mt-1 h-7 w-28" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        </div>
      </div>
    </AppPage>
  );
}
