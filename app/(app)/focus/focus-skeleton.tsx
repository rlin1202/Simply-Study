import { Skeleton } from "@/components/ui/skeleton";

/** The shape of the start form, which is what most visits show. */
export function FocusSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-2">
      <Skeleton className="h-96" />
      <Skeleton className="h-96" />
    </div>
  );
}
