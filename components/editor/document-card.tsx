import { cn } from "cn";
import Link from "next/link";

import { focusRing } from "@/components/ui/styles";

/** The cards of a list of documents: one column on phones, a grid from 768px. */
export function DocumentGrid({ children }: { children: React.ReactNode }) {
  return (
    // A save moves its card to the top, and the browser would scroll after it.
    <ul className="grid gap-2 [overflow-anchor:none] rounded-lg bg-muted p-2 md:grid-cols-2 md:gap-4 md:p-4 lg:grid-cols-3">
      {children}
    </ul>
  );
}

/**
 * One document in the list. From 768px it has a small sheet of paper with the start of the text
 * on it. That is a picture of what the lines below say, so screen readers skip it.
 */
export function DocumentCard({
  href,
  title,
  excerpt,
  menu,
  children,
}: {
  href: string;
  title: string;
  excerpt: string;
  /** A button in the corner. It lies over the card, because a link can't have a button in it. */
  menu?: React.ReactNode;
  /** What is under the title, such as the date. */
  children: React.ReactNode;
}) {
  return (
    <li className="relative min-w-0">
      <Link
        href={href}
        className={cn(
          "flex h-full flex-col overflow-hidden rounded-md border border-border bg-card text-card-foreground hover:border-input",
          focusRing,
        )}
      >
        <div
          aria-hidden
          className="h-44 overflow-hidden border-b border-border bg-muted px-6 pt-4 max-md:hidden"
        >
          <div className="flex h-full flex-col gap-2 rounded-t-sm border border-b-0 border-border bg-card p-4 shadow-sm dark:shadow-none">
            <p dir="auto" className="truncate text-sm font-extrabold">{title}</p>
            <p dir="auto" className="line-clamp-5 text-xs wrap-anywhere text-muted-foreground">{excerpt}</p>
          </div>
        </div>
        <div className={cn("flex flex-col gap-1 p-3 md:px-4", menu && "pr-13 md:pr-13")}>
          <h3 dir="auto" className="line-clamp-2 text-base wrap-anywhere font-bold">{title}</h3>
          {excerpt && (
            <p dir="auto" className="line-clamp-2 text-sm wrap-anywhere text-muted-foreground md:sr-only">
              {excerpt}
            </p>
          )}
          {children}
        </div>
      </Link>
      {menu && <div className="absolute right-1 bottom-1">{menu}</div>}
    </li>
  );
}
