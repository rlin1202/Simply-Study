"use client";

import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import type { SectionIcon } from "@/components/illustrations/section-icons";

import { BOTTOM_NAV_ITEMS, isActivePath, NAV_ITEMS } from "./nav-items";

const focusRing =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

/**
 * On pages such as /notes/123 the path is not known while Next.js builds the page. Until it is,
 * the links show without marking the current one.
 */
export function WithPathname({ children }: { children: (pathname: string) => React.ReactNode }) {
  return (
    <Suspense fallback={children("")}>
      <ReadPathname>{children}</ReadPathname>
    </Suspense>
  );
}

function ReadPathname({ children }: { children: (pathname: string) => React.ReactNode }) {
  return children(usePathname());
}

/** The vertical list used by the sidebar and the drawer. */
export function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <WithPathname>
      {(pathname) => <NavList pathname={pathname} onNavigate={onNavigate} />}
    </WithPathname>
  );
}

function NavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main">
      <ul className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => (
          <li key={item.href}>
            <NavLink item={item} pathname={pathname} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** For everything in the sidebar and the drawer, so links and buttons line up. */
export const sidebarRow =
  "flex min-h-11 w-full items-center justify-start gap-3 rounded-md px-3 text-base font-semibold text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";

/** A line icon as wide, with its margin, as the illustrated ones. */
export const sidebarLineIcon = "mx-1 size-4.5 shrink-0";

/** One link in the sidebar or the drawer. */
export function NavLink({
  item: { href, label, icon: Icon },
  children,
  iconClassName,
  pathname,
  onNavigate,
}: {
  item: { href: string; label: string; icon: SectionIcon | LucideIcon };
  /** After the label. */
  children?: React.ReactNode;
  iconClassName?: string;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={isActivePath(pathname, href) ? "page" : undefined}
      className={cn(
        sidebarRow,
        "aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-extrabold aria-[current=page]:text-sidebar-accent-foreground",
        // A bar at the edge, so that the color isn't the only mark: the text is bold too.
        "relative aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-2.5 aria-[current=page]:before:left-0 aria-[current=page]:before:w-1 aria-[current=page]:before:rounded-full aria-[current=page]:before:bg-primary forced-colors:aria-[current=page]:before:bg-[Highlight]",
        focusRing,
      )}
    >
      <Icon aria-hidden className={iconClassName} />
      {label}
      {children}
    </Link>
  );
}

/** The bar at the bottom of a phone screen. In a very low window it is at the end of the page. */
export function BottomNav() {
  return <WithPathname>{(pathname) => <BottomNavList pathname={pathname} />}</WithPathname>;
}

function BottomNavList({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] very-low:absolute md:hidden focus-mode:hidden"
    >
      <ul className="grid h-14 grid-cols-5">
        {BOTTOM_NAV_ITEMS.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isActivePath(pathname, href) ? "page" : undefined}
              className={cn(
                "flex h-full min-h-11 flex-col items-center justify-center gap-1 text-sm text-muted-foreground aria-[current=page]:font-extrabold aria-[current=page]:text-foreground",
                "relative aria-[current=page]:before:absolute aria-[current=page]:before:top-0 aria-[current=page]:before:h-0.75 aria-[current=page]:before:w-8 aria-[current=page]:before:rounded-b-full aria-[current=page]:before:bg-primary forced-colors:aria-[current=page]:before:bg-[Highlight]",
                focusRing,
              )}
            >
              <Icon aria-hidden />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
