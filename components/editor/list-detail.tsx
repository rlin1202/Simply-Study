import { Suspense } from "react";

import { OpenMarker } from "./open-marker";

/**
 * A list next to the open item. Below 1024px only one of them shows: the list, or the item when
 * the URL names one. Side by side, the list is a soft panel and the item a card.
 */
export function ListDetail({ list, children }: { list: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="group/panes flex-1 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-6">
      {/* The URL is not known while Next.js builds the page, so whatever reads it has to wait. */}
      <Suspense fallback={null}>
        <OpenMarker />
      </Suspense>
      <div className="max-lg:group-has-[>[data-open]]/panes:hidden lg:self-start lg:rounded-lg lg:bg-muted lg:p-2">
        {list}
      </div>
      <div className="max-lg:hidden max-lg:group-has-[>[data-open]]/panes:block lg:rounded-lg lg:border lg:border-border lg:bg-card lg:p-6">
        {children}
      </div>
    </div>
  );
}
