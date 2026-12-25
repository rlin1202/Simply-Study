import * as React from "react";
import { cn } from "cn";

/** A placeholder block. Give it the size of what will replace it, so nothing jumps. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("rounded-md bg-accent motion-safe:animate-pulse", className)}
      {...props}
    />
  );
}

export { Skeleton };
