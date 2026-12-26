import * as React from "react";
import { cn } from "cn";

/** A soft surface that groups a heading with the cards under it. Unlike a Card, it can hold Cards. */
function Panel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="panel"
      className={cn("flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-2", className)}
      {...props}
    />
  );
}

export { Panel };
