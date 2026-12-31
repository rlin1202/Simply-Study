import * as React from "react";
import { cn } from "cn";

import { fieldClasses, focusRing } from "./styles";

/** Grows with its text where the browser supports `field-sizing`, and scrolls elsewhere. */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      // As in Input, but for each paragraph.
      dir="auto"
      className={cn(fieldClasses, focusRing, "field-sizing-content min-h-20 py-2", className)}
      {...props}
    />
  );
}

export { Textarea };
