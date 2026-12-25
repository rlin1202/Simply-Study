"use client";

import * as React from "react";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;

const SIDE_CLASSES = {
  left: "left-0 border-r motion-safe:data-open:slide-in-from-left motion-safe:data-closed:slide-out-to-left",
  right:
    "right-0 border-l motion-safe:data-open:slide-in-from-right motion-safe:data-closed:slide-out-to-right",
};

const motionClasses =
  "motion-safe:duration-150 motion-safe:data-open:animate-in motion-safe:data-open:ease-out motion-safe:data-closed:animate-out motion-safe:data-closed:ease-in";

/** A panel that slides in from a side. Radix traps focus inside and closes it on Escape. */
function SheetContent({
  className,
  children,
  side = "right",
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & { side?: keyof typeof SIDE_CLASSES }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay
        className={cn(
          "fixed inset-0 z-50 bg-background/80 motion-safe:data-open:fade-in-0 motion-safe:data-closed:fade-out-0",
          motionClasses,
        )}
      />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          "fixed inset-y-0 z-50 flex w-3/4 max-w-sm flex-col gap-4 overflow-y-auto border-border bg-popover p-4 text-popover-foreground shadow-md dark:shadow-none",
          motionClasses,
          SIDE_CLASSES[side],
          className,
        )}
        {...props}
      >
        {/* First in the DOM because Radix skips links when it picks where focus starts. */}
        <SheetPrimitive.Close asChild>
          <Button variant="ghost" size="icon" aria-label="Close" className="absolute top-2 right-2">
            <XIcon aria-hidden />
          </Button>
        </SheetPrimitive.Close>
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title className={cn("text-lg font-semibold", className)} {...props} />;
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger };
