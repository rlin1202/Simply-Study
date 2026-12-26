"use client";

import { SettingsIcon } from "lucide-react";

import { NavLink, WithPathname } from "./nav-links";

/** Sits with Theme and Sign out, because the bottom bar on phones has no room for a sixth link. */
export function SettingsLink({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <WithPathname>
      {(pathname) => (
        <NavLink
          item={{ href: "/settings", label: "Settings", icon: SettingsIcon }}
          pathname={pathname}
          onNavigate={onNavigate}
        />
      )}
    </WithPathname>
  );
}
