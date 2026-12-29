import { NavDrawer } from "@/components/shell/nav-drawer";
import { PageFocus } from "@/components/shell/page-focus";

import { BackLink } from "./back-link";

export type DocumentSection = { href: "/notes" | "/journal"; name: string };

/**
 * The frame of an open note or entry: one slim bar over a page of paper on a soft desk. It takes
 * the place of AppPage, so whatever is inside brings the page's only <h1>.
 */
export function DocumentPage({
  section,
  bar,
  notice,
  children,
}: {
  /** Where the way back leads. */
  section: DocumentSection;
  /** What the bar shows after the way back. */
  bar?: React.ReactNode;
  /** A message about the document, above the paper. */
  notice?: React.ReactNode;
  /** What is on the paper. */
  children: React.ReactNode;
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-w-0 flex-1 flex-col border-border bg-muted lg:border-l"
    >
      <PageFocus />
      {/* globals.css leaves room for it above the text cursor and whatever gets the focus. */}
      <div
        data-document-bar
        className="group/bar sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-border bg-background px-2 lg:px-4"
      >
        {/* Between the bottom bar of phones and the sidebar of large screens. */}
        <div className="hidden md:block lg:hidden">
          <NavDrawer />
        </div>
        <BackLink {...section} />
        {bar}
      </div>
      <div className="mx-auto flex w-full max-w-[52rem] flex-1 flex-col gap-3 px-2 pt-2 md:p-6 lg:p-8">
        {notice}
        {/* The writing fields have no border of their own: the edge of the paper is theirs, and it
            shows the focus. On phones the paper runs down to the bottom bar. */}
        <div className="flex flex-1 flex-col gap-4 rounded-sm border border-input bg-card p-5 text-card-foreground shadow-sm has-[[data-on-paper]:focus-visible]:border-ring max-md:rounded-b-none max-md:border-b-0 md:p-12 lg:min-h-[60rem] lg:p-16 dark:shadow-none">
          {children}
        </div>
      </div>
    </main>
  );
}
