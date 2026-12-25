import { Skeleton } from "@/components/ui/skeleton";

/** The shape of the start form, which is what most visits show. */
export function FocusSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Skeleton className="h-72" />
    </div>
  );
}
