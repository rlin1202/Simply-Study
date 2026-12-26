import type { LucideIcon } from "lucide-react";

import type { SectionIcon } from "@/components/illustrations/section-icons";

/** Shown in place of a list that has nothing in it yet. */
export function EmptyState({
  icon: Icon,
  heading,
  guidance,
  action,
}: {
  /** The drawing of a section, or a line icon where there is none. */
  icon: SectionIcon | LucideIcon;
  heading: string;
  guidance: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 py-12 text-center">
      <Icon aria-hidden className="size-10 text-muted-foreground" />
      <h2 className="text-lg font-extrabold">{heading}</h2>
      <p className="text-sm text-muted-foreground">{guidance}</p>
      {action}
    </div>
  );
}
