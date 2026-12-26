import {
  BookOpenIcon,
  CalendarDaysIcon,
  NotebookTextIcon,
  SquareKanbanIcon,
  TimerIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

/** The sidebar, the drawer and the bottom bar all read this list, so they cannot disagree. */
export const NAV_ITEMS = [
  { href: "/tasks", label: "Tasks", icon: SquareKanbanIcon },
  { href: "/calendar", label: "Calendar", icon: CalendarDaysIcon },
  { href: "/notes", label: "Notes", icon: NotebookTextIcon },
  { href: "/journal", label: "Journal", icon: BookOpenIcon },
  { href: "/focus", label: "Focus", icon: TimerIcon },
] as const;

/** True on the section's own page and on pages below it, such as /notes/123. */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
