import {
  CalendarArt,
  FocusArt,
  HomeArt,
  JournalArt,
  NotesArt,
  TasksArt,
} from "@/components/illustrations/section-icons";

/** The sidebar and the drawer show all of these. */
export const NAV_ITEMS = [
  { href: "/", label: "Home", icon: HomeArt },
  { href: "/tasks", label: "Tasks", icon: TasksArt },
  { href: "/calendar", label: "Calendar", icon: CalendarArt },
  { href: "/notes", label: "Notes", icon: NotesArt },
  { href: "/journal", label: "Journal", icon: JournalArt },
  { href: "/focus", label: "Focus", icon: FocusArt },
] as const;

/** The bottom bar has room for five. The journal is in the drawer and on Home. */
export const BOTTOM_NAV_ITEMS = NAV_ITEMS.filter(({ href }) => href !== "/journal");

/** True on the section's own page and on pages below it, such as /notes/123. */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
