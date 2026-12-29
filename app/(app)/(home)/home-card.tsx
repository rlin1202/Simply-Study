import Link from "next/link";
import { Suspense, useId } from "react";

import { ListErrorBoundary } from "@/components/editor/load-error";
import { Card } from "@/components/ui/card";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { focusRing, insetFocusRing } from "@/components/ui/styles";

/** A row in a HomePanel. The card around it cuts off its corners. */
export const cardRow = `${insetFocusRing} flex min-h-13 items-center gap-3 px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground`;

/** A heading and the link to everything it shows a part of. */
export function SectionHeader({
  id,
  title,
  link,
}: {
  id: string;
  title: string;
  link: { href: string; label: string };
}) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <h2 id={id} className="text-lg font-extrabold">
        {title}
      </h2>
      <Link
        href={link.href}
        className={`${focusRing} inline-flex items-center rounded-sm text-sm font-bold text-primary hover:underline touch:min-h-11`}
      >
        {link.label}
      </Link>
    </div>
  );
}

/** A panel on Home: a heading over one card of rows. */
export function HomePanel({
  title,
  link,
  children,
}: {
  title: string;
  link: { href: string; label: string };
  children: React.ReactNode;
}) {
  const headingId = useId();
  return (
    <Panel role="region" aria-labelledby={headingId}>
      <div className="px-2">
        <SectionHeader id={headingId} title={title} link={link} />
      </div>
      <Card className="gap-0 overflow-hidden p-0">{children}</Card>
    </Panel>
  );
}

/**
 * Loads and fails on its own, so a slow or broken query never holds back the rest of Home.
 * `what` completes "Couldn't load …".
 */
export function LoadsAlone({ what, children }: { what: string; children: React.ReactNode }) {
  return (
    <ListErrorBoundary what={what}>
      <Suspense fallback={<RowsSkeleton />}>{children}</Suspense>
    </ListErrorBoundary>
  );
}

export function CardEmpty({ children }: { children: React.ReactNode }) {
  return <p className="p-3 text-sm text-muted-foreground">{children}</p>;
}

function RowsSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-3">
      <p role="status" className="sr-only">
        Loading
      </p>
      <Skeleton className="h-9" />
      <Skeleton className="h-9" />
      <Skeleton className="h-9" />
    </div>
  );
}
