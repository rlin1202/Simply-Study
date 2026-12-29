"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { insetFocusRing } from "@/components/ui/styles";

const TABS = [
  { href: "/settings/profile", label: "Profile" },
  { href: "/settings/preferences", label: "Preferences" },
  { href: "/settings/tags", label: "Tags" },
  { href: "/settings/account", label: "Account" },
] as const;

/**
 * Looks like components/ui/tabs.tsx but is a list of links. Every tab has its own address, and
 * the ARIA tab pattern is for panels that switch within one page.
 */
export function SettingsTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings">
      <ul className="flex gap-1 border-b border-border">
        {TABS.map(({ href, label }) => (
          <li key={href} className="max-md:flex-auto">
            <Link
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={cn(
                "-mb-px flex min-h-9 items-center justify-center border-b-2 border-transparent px-2 text-sm whitespace-nowrap text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:font-bold aria-[current=page]:text-foreground forced-colors:not-aria-[current=page]:border-b-0 touch:min-h-11 md:px-4",
                insetFocusRing,
              )}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
