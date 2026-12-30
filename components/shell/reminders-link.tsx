"use client";

import { BellIcon } from "lucide-react";

import { NavLink, sidebarLineIcon, WithPathname } from "./nav-links";

/** Not a section with a drawing of its own, so it sits with Settings. */
export function RemindersLink({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <WithPathname>
      {(pathname) => (
        <NavLink
          item={{ href: "/reminders", label: "Reminders", icon: BellIcon }}
          iconClassName={sidebarLineIcon}
          pathname={pathname}
          onNavigate={onNavigate}
        />
      )}
    </WithPathname>
  );
}
