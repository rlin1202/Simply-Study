import { NavDrawer } from "@/components/shell/nav-drawer";
import { PageFocus } from "@/components/shell/page-focus";

import { BackLink } from "./back-link";

export type DocumentSection = { href: "/notes" | "/journal"; name: string };

/** For the text of a document. The paper around it is its border and shows the focus. */
export const PAPER_TEXT = { "aria-label": "Text", "data-on-paper": "" };

type DocumentFrameProps = {
  /** Where the way back leads. */
  section: DocumentSection;
  /** What the bar shows after the way back. */
  bar?: React.ReactNode;
  /** The formatting buttons, under the bar. On phones they show themselves at the bottom. */
  toolbar?: React.ReactNode;
  children: React.ReactNode;
};

/**
 * What an open note and an open journal entry share: one slim bar over a soft desk. It takes the
 * place of AppPage, so whatever is inside brings the page's only <h1>.
 */
export function DocumentFrame({ section, bar, toolbar, children }: DocumentFrameProps) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="group/writing flex min-w-0 flex-1 flex-col border-border bg-muted lg:border-l"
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
      {toolbar && (
        <div className="border-border bg-background md:sticky md:z-20 md:top-12 md:border-b md:px-2 md:py-1 lg:px-4">
          {toolbar}
        </div>
      )}
      {children}
    </main>
  );
}

/** An open note: a page of paper on the desk. */
export function DocumentPage({
  notice,
  children,
  ...frame
}: DocumentFrameProps & {
  /** A message about the document, above the paper. */
  notice?: React.ReactNode;
}) {
  return (
    <DocumentFrame {...frame}>
      <div className="mx-auto flex w-full max-w-[52rem] flex-1 flex-col gap-3 px-2 pt-2 md:p-6 lg:p-8">
        {notice}
        {/* The writing fields have no border of their own: the edge of the paper is theirs, and it
            shows the focus. On phones the paper runs down to the bottom bar, so the edge would be
            two loose lines. The text cursor and the formatting buttons show the focus there. */}
        <div className="flex flex-1 flex-col gap-4 rounded-sm border border-input bg-card p-5 text-card-foreground shadow-sm md:has-[[data-on-paper]:focus-visible]:border-ring max-md:rounded-b-none max-md:border-b-0 md:p-12 lg:min-h-[60rem] lg:p-16 dark:shadow-none">
          {children}
        </div>
      </div>
    </DocumentFrame>
  );
}
