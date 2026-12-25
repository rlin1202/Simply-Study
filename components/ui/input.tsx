import * as React from "react";
import { cn } from "cn";

import { fieldClasses, focusRing } from "./styles";

function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(fieldClasses, focusRing, "h-9 max-md:min-h-11", className)}
      {...props}
    />
  );
}

export { Input };
