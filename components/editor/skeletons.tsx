import { Skeleton } from "@/components/ui/skeleton";

export function ListSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-1">
      <span className="sr-only">Loading the list…</span>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex flex-col gap-1 px-3 py-2">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

export function EditorSkeleton() {
  return (
    <div role="status" className="flex max-w-[68ch] flex-col gap-4">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-9 w-32" />
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-80 w-full" />
    </div>
  );
}
