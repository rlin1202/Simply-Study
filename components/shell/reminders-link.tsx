"use client";

import { BellIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { useDueCount } from "@/lib/reminders/due-count";

import { NavLink, sidebarLineIcon, WithPathname } from "./nav-links";

/** Not a section with a drawing of its own, so it sits with Settings. */
export function RemindersLink({ onNavigate }: { onNavigate?: () => void }) {
  const due = useDueCount();
  return (
    <WithPathname>
      {(pathname) => (
        <NavLink
          item={{ href: "/reminders", label: "Reminders", icon: BellIcon }}
          iconClassName={sidebarLineIcon}
          pathname={pathname}
          onNavigate={onNavigate}
        >
          {due > 0 && (
            <Badge variant="info" className="ml-auto tabular-nums">
              {due} due
            </Badge>
          )}
        </NavLink>
      )}
    </WithPathname>
  );
}
