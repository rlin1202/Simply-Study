import { Skeleton } from "@/components/ui/skeleton";

/** The shape of the start form, or of a session if one is probably open. CSS picks one of them. */
export function FocusSkeleton() {
  return (
    <>
      <div className="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-2 focus-mode:hidden">
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
      </div>
      <div className="hidden flex-1 flex-col bg-muted focus-mode:flex">
        <div className="h-12 border-b border-border bg-background" />
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6">
          <Skeleton className="h-52 bg-card" />
          <Skeleton className="min-h-60 flex-1 bg-card" />
        </div>
      </div>
    </>
  );
}
