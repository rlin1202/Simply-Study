import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const badgeVariants = cva(
  "inline-flex w-fit max-w-full shrink-0 items-center gap-1.5 rounded-sm border px-1.5 py-0.5 text-xs font-medium [&>svg]:size-3.5 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "border-border bg-secondary text-secondary-foreground",
        info: "border-status-info/30 bg-status-info-bg text-status-info",
        success: "border-status-success/30 bg-status-success-bg text-status-success",
        warning: "border-status-warning/30 bg-status-warning-bg text-status-warning",
        danger: "border-status-danger/30 bg-status-danger-bg text-status-danger",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

/** Color never carries the meaning alone: always give a badge text, and a status an icon too. */
function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & { variant?: BadgeVariant }) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants, type BadgeVariant };
