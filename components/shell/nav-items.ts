import {
  BookOpenIcon,
  CalendarDaysIcon,
  HouseIcon,
  NotebookTextIcon,
  SquareKanbanIcon,
  TimerIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

/** The sidebar and the drawer show all of these. */
export const NAV_ITEMS = [
  { href: "/", label: "Home", icon: HouseIcon },
  { href: "/tasks", label: "Tasks", icon: SquareKanbanIcon },
  { href: "/calendar", label: "Calendar", icon: CalendarDaysIcon },
  { href: "/notes", label: "Notes", icon: NotebookTextIcon },
  { href: "/journal", label: "Journal", icon: BookOpenIcon },
  { href: "/focus", label: "Focus", icon: TimerIcon },
] as const;

/** The bottom bar has room for five. The journal is in the drawer and on Home. */
export const BOTTOM_NAV_ITEMS = NAV_ITEMS.filter(({ href }) => href !== "/journal");

/** True on the section's own page and on pages below it, such as /notes/123. */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
