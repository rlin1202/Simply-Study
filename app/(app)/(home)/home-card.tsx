import Link from "next/link";
import { Suspense, useId } from "react";

import { ListErrorBoundary } from "@/components/editor/load-error";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { focusRing } from "@/components/ui/styles";

/**
 * The frame of every card on Home. Each card loads and fails on its own, so a slow or broken
 * query never holds back the others.
 */
export function HomeCard({
  title,
  link,
  what,
  children,
}: {
  title: string;
  link: { href: string; label: string };
  /** Completes "Couldn't load …". */
  what: string;
  children: React.ReactNode;
}) {
  const headingId = useId();
  return (
    <Card role="region" aria-labelledby={headingId} className="min-w-0 gap-2">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id={headingId} className="text-lg font-extrabold">
          {title}
        </h2>
        <Link
          href={link.href}
          className={`${focusRing} inline-flex items-center rounded-sm text-sm font-medium text-primary hover:underline max-md:min-h-11`}
        >
          {link.label}
        </Link>
      </div>
      <ListErrorBoundary what={what}>
        <Suspense fallback={<RowsSkeleton />}>{children}</Suspense>
      </ListErrorBoundary>
    </Card>
  );
}

export function CardEmpty({ children }: { children: React.ReactNode }) {
  return <p className="py-2 text-sm text-muted-foreground">{children}</p>;
}

function RowsSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="sr-only">
        Loading
      </p>
      <Skeleton className="h-9" />
      <Skeleton className="h-9" />
      <Skeleton className="h-9" />
    </div>
  );
}
