import * as React from "react";
import { cn } from "cn";

/** Flat on purpose: the spec uses a border instead of a shadow. Never put a Card in a Card. */
function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn(
        "flex flex-col gap-4 rounded-md border border-border bg-card p-4 text-card-foreground",
        className,
      )}
      {...props}
    />
  );
}

export { Card };
