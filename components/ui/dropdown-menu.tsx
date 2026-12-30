"use client";

import * as React from "react";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";

import { fadeMotion, insetFocusRing, menuItem, popoverPanel } from "./styles";

const DropdownMenu = DropdownMenuPrimitive.Root;
const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;

function DropdownMenuContent({
  className,
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <MenuPanel
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        className={cn(
          popoverPanel,
          fadeMotion,
          "max-h-(--radix-dropdown-menu-content-available-height) min-w-40 overflow-y-auto p-1",
          className,
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

/** Below this height a menu shows only two or three items above or under its button. */
const LOW_WINDOW = 540;

/** Only on the page while the menu is open, so it can look at the window. */
function MenuPanel(props: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  // Beside its button, the menu can use the whole height of the window.
  const [beside] = React.useState(() =>
    window.innerHeight < LOW_WINDOW ? ({ side: "left", collisionPadding: 8 } as const) : {},
  );
  return <DropdownMenuPrimitive.Content {...beside} {...props} />;
}

function DropdownMenuItem({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item>) {
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      className={cn(menuItem, insetFocusRing, className)}
      {...props}
    />
  );
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(menuItem, insetFocusRing, "pr-8", className)}
      {...props}
    >
      {children}
      <DropdownMenuPrimitive.ItemIndicator className="absolute right-2">
        <CheckIcon aria-hidden />
      </DropdownMenuPrimitive.ItemIndicator>
    </DropdownMenuPrimitive.RadioItem>
  );
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
};
