"use client";

import { cn } from "cn";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";

import { insetFocusRing } from "@/components/ui/styles";

/** One row of the list. `id` is the last part of `href`, which marks the open item. */
export function ListLink({
  id,
  href,
  children,
}: {
  id: string;
  href: string;
  children: React.ReactNode;
}) {
  const isOpen = useSelectedLayoutSegment() === id;
  return (
    <Link
      href={href}
      aria-current={isOpen ? "page" : undefined}
      className={cn(
        "flex min-h-11 flex-col gap-1 rounded-md border border-transparent px-3 py-2 hover:bg-accent hover:text-accent-foreground aria-[current=page]:border-input aria-[current=page]:bg-card aria-[current=page]:text-card-foreground forced-colors:not-aria-[current=page]:border-0",
        insetFocusRing,
      )}
    >
      {children}
    </Link>
  );
}
