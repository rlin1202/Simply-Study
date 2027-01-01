import { Skeleton } from "@/components/ui/skeleton";

export const HistorySkeleton = () => (
  <div className="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-[2fr_3fr]">
    <p role="status" className="sr-only">
      Loading the history
    </p>
    <Skeleton className="h-96" />
    <Skeleton className="h-96" />
  </div>
);
