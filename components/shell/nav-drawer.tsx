"use client";

import { MenuIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

import { NavLinks } from "./nav-links";
import { RemindersLink } from "./reminders-link";
import { SettingsLink } from "./settings-link";
import { SignOutButton } from "./sign-out-button";
import { ThemeSwitcher } from "./theme-switcher";

/** Holds what the sidebar shows, for screens too narrow for a sidebar. */
export function NavDrawer() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu" className="lg:hidden">
          <MenuIcon aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="left">
        <SheetTitle translate="no">Simply Study</SheetTitle>
        <SheetDescription className="sr-only">Go to a section, reminders or settings, change the theme or sign out.</SheetDescription>
        {/* The layout stays mounted between pages, so the drawer has to be closed by hand. */}
        <NavLinks onNavigate={() => setOpen(false)} />
        <div className="mt-auto flex flex-col gap-1">
          <RemindersLink onNavigate={() => setOpen(false)} />
          <SettingsLink onNavigate={() => setOpen(false)} />
          <ThemeSwitcher />
          <SignOutButton />
        </div>
      </SheetContent>
    </Sheet>
  );
}
