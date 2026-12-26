import { cn } from "cn";
import Link from "next/link";

import { focusRing } from "@/components/ui/styles";

/** Underlined, so it does not depend on color alone. */
export function TextLink({ className, ...props }: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        focusRing,
        "inline-flex items-center rounded-sm text-sm font-medium underline underline-offset-4 max-md:min-h-11",
        className,
      )}
      {...props}
    />
  );
}
