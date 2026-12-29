import { Skeleton } from "@/components/ui/skeleton";

import { DocumentGrid } from "./document-card";
import { DocumentPage, type DocumentSection } from "./document-page";

export function ListSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading the list…</span>
      <DocumentGrid>
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i}>
            <Skeleton className="h-28 w-full rounded-md md:h-64" />
          </li>
        ))}
      </DocumentGrid>
    </div>
  );
}

export function DocumentSkeleton({ section }: { section: DocumentSection }) {
  return (
    <DocumentPage section={section}>
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">Loading…</span>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-80 w-full" />
      </div>
    </DocumentPage>
  );
}
