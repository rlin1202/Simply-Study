"use client";

import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { navigationApi } from "@/lib/navigation-api";

/**
 * How many steps back the list is, if the student came from there and has only turned pages since.
 * Null if not, or in a browser without the Navigation API.
 */
function stepsBackTo(href: string): number | null {
  const navigation = navigationApi();
  const now = navigation?.currentEntry?.index;
  if (!navigation || now === undefined) return null;
  const entries = navigation.entries();
  for (let index = now - 1; index >= 0; index--) {
    const { url } = entries[index];
    const path = url && new URL(url).pathname;
    if (path === href) return now - index;
    if (!path || !path.startsWith(`${href}/`)) return null;
  }
  return null;
}

/**
 * Leaves the open document for the list it is in. If the list is right behind it in the history, this
 * goes back to it, because the browser then shows the place in the list where the student was.
 */
export function BackLink({ href, name }: { href: string; name: string }) {
  return (
    <Button variant="ghost" asChild className="max-w-full min-w-0 shrink px-2">
      <Link
        href={href}
        onClick={(event) => {
          // With one of these keys the browser opens a new tab or window.
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          const steps = stepsBackTo(href);
          if (steps === null) return;
          event.preventDefault();
          history.go(-steps);
        }}
      >
        <ArrowLeftIcon aria-hidden />
        {/* On a phone the arrow is enough when the bar has to say that something isn't saved. */}
        <span className="min-w-0 truncate max-sm:group-has-[[data-save-details]]/bar:sr-only">
          <span className="sr-only">Back to </span>
          {name}
        </span>
      </Link>
    </Button>
  );
}
