import * as React from "react";
import { cn } from "cn";

import { fieldClasses, focusRing } from "./styles";

function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      // The first letter decides, so Arabic and Hebrew start on the right. A `dir` in `props` wins.
      dir="auto"
      className={cn(fieldClasses, focusRing, "h-9 touch:min-h-11", className)}
      {...props}
    />
  );
}

export { Input };
