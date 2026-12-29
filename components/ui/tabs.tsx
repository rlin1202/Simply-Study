"use client";

import * as React from "react";
import { cn } from "cn";
import { Tabs as TabsPrimitive } from "radix-ui";

import { focusRing } from "./styles";

const Tabs = TabsPrimitive.Root;

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn("flex gap-1 border-b border-border", className)}
      {...props}
    />
  );
}

/** The open tab has an underline and bold text, so it does not depend on color. */
function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "-mb-px min-h-9 flex-1 border-b-2 border-transparent px-2 text-sm whitespace-nowrap text-muted-foreground data-active:border-primary data-active:font-bold data-active:text-foreground forced-colors:not-data-[state=active]:border-b-0 touch:min-h-11",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content data-slot="tabs-content" className={cn(focusRing, className)} {...props} />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
