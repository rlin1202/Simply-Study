import { Skeleton } from "@/components/ui/skeleton";

/** The list of decks or quizzes: one column on phones, a grid from 768px. */
export function CardGrid({ children }: { children: React.ReactNode }) {
  return (
    <ul className="grid grid-cols-1 gap-2 rounded-lg bg-muted p-2 md:grid-cols-2 md:gap-4 md:p-4 lg:grid-cols-3">
      {children}
    </ul>
  );
}

export function ListSkeleton({ label }: { label: string }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <CardGrid>
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i}>
            <Skeleton className="h-24 w-full rounded-md" />
          </li>
        ))}
      </CardGrid>
    </div>
  );
}
