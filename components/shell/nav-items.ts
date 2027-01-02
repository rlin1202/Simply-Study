import {
  CalendarArt,
  FlashcardsArt,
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
  { href: "/flashcards", label: "Flashcards", icon: FlashcardsArt },
  { href: "/focus", label: "Focus", icon: FocusArt },
] as const;

/** The bottom bar has room for five. These are only in the drawer, and the journal is on Home too. */
const NOT_IN_BAR: readonly string[] = ["/journal", "/flashcards"];
export const BOTTOM_NAV_ITEMS = NAV_ITEMS.filter(({ href }) => !NOT_IN_BAR.includes(href));

/** True on the section's own page and on pages below it, such as /notes/123. */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
