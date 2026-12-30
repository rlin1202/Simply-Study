import { cn } from "cn";

import { Skeleton } from "@/components/ui/skeleton";

/**
 * The Journal's open book, so that it is never mistaken for a page of Notes. From 768px it lies
 * open with two pages. A phone shows one page, with the fold on its left and the cover behind it.
 */
export function Book({
  left,
  right,
  isWriting = false,
  className,
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  /** The edge of the pages is then the border of the text field, and shows its focus from 768px. */
  isWriting?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col bg-journal-cover pt-2.5 pr-2.5 md:rounded-lg md:p-3 md:shadow-sm md:dark:shadow-none",
        className,
      )}
    >
      <div
        className={cn(
          "grid flex-1 border border-transparent bg-card text-card-foreground max-md:grid-rows-[auto_1fr] max-md:rounded-tr-md md:min-h-[42rem] md:rounded-sm",
          // The month in the list needs half of the book, or its days are too narrow for a finger.
          isWriting
            ? "border-input md:grid-cols-[5fr_8fr] md:has-[[data-on-paper]:focus-visible]:border-ring"
            : "max-md:border-0 md:grid-cols-2 xl:grid-cols-[5fr_8fr]",
        )}
      >
        <section className="flex min-w-0 flex-col gap-5 p-4 pl-6 max-md:bg-linear-to-r max-md:from-journal-fold max-md:to-transparent max-md:to-[1.25rem] md:border-r md:border-journal-line md:bg-linear-to-l md:from-journal-fold md:to-transparent md:to-[2rem] md:px-6 md:py-8 md:pr-8">
          {left}
        </section>
        <section className="flex min-w-0 flex-col bg-linear-to-r from-journal-fold to-transparent to-[1.25rem] p-4 pl-6 max-md:pt-0 md:to-[2rem] md:p-8 md:pl-10">
          {right}
        </section>
      </div>
    </div>
  );
}

export function BookSkeleton({
  label,
  isWriting,
  className,
}: {
  label: string;
  isWriting?: boolean;
  className?: string;
}) {
  return (
    <div role="status" className="flex flex-1 flex-col">
      <span className="sr-only">{label}</span>
      <Book
        isWriting={isWriting}
        className={className}
        left={
          <>
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-64 w-full" />
          </>
        }
        right={<Skeleton className="h-80 w-full" />}
      />
    </div>
  );
}
