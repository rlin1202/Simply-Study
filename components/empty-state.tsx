import type { LucideIcon } from "lucide-react";

/** Shown in place of a list that has nothing in it yet. */
export function EmptyState({
  icon: Icon,
  heading,
  guidance,
  action,
}: {
  icon: LucideIcon;
  heading: string;
  guidance: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 py-12 text-center">
      <Icon aria-hidden className="size-8 text-muted-foreground" />
      <h2 className="text-lg font-extrabold">{heading}</h2>
      <p className="text-sm text-muted-foreground">{guidance}</p>
      {action}
    </div>
  );
}
