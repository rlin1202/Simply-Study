import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import type { Tag } from "@/db/queries/tasks";
import { inkOn, isHex } from "@/lib/tasks/color";
import { toTagColor } from "@/lib/tasks/tag-colors";

/** Black or white, whichever is easier to read on the tag's own color. */
const INK = { dark: "text-tag-ink-dark", light: "text-tag-ink-light" };

/** Every place that shows a tag uses this, so a tag looks the same everywhere. */
export function TagBadge({
  tag: { name, colorToken },
  className,
}: {
  tag: Pick<Tag, "name" | "colorToken">;
  className?: string;
}) {
  const text = <span dir="auto" className="truncate">{name}</span>;
  if (!isHex(colorToken)) {
    return (
      <Badge variant={toTagColor(colorToken)} className={className}>
        {text}
      </Badge>
    );
  }
  return (
    <Badge
      // The edge keeps a white tag visible on white, and a black one on the dark theme.
      className={cn("border-foreground/20", INK[inkOn(colorToken)], className)}
      style={{ backgroundColor: colorToken }}
    >
      {text}
    </Badge>
  );
}
