import { redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { FocusPageMarker } from "@/components/shell/focus-page-marker";
import { BottomNav, NavLinks } from "@/components/shell/nav-links";
import { PageAnnouncer } from "@/components/shell/page-announcer";
import { RemindersLink } from "@/components/shell/reminders-link";
import { SettingsLink } from "@/components/shell/settings-link";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { ThemeSwitcher } from "@/components/shell/theme-switcher";
import { requireAccount } from "@/lib/auth/session";

import { FocusMemoryProvider } from "./focus/focus-memory";
import { loadReminders } from "./reminders/load";
import { ReminderNotices } from "./reminders/reminder-notices";

/** The shell around every signed-in page. The (app) folder groups routes without changing URLs. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="relative flex flex-1">
      <FocusPageMarker />
      <PageAnnouncer />
      <Suspense fallback={null}>
        <SignInCheck />
      </Suspense>
      <Suspense fallback={null}>
        <Reminders />
      </Suspense>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-4 overflow-y-auto bg-sidebar p-4 text-sidebar-foreground lg:flex focus-mode:hidden">
        <p translate="no" className="px-3 text-lg font-extrabold tracking-tight">Simply Study</p>
        <NavLinks />
        <div className="mt-auto flex flex-col gap-1">
          <RemindersLink />
          <SettingsLink />
          <ThemeSwitcher />
          <SignOutButton />
        </div>
      </aside>
      {/* The bottom padding keeps the end of the page clear of the fixed bar on phones. */}
      <div className="flex min-w-0 flex-1 flex-col max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))] focus-mode:pb-0">
        <FocusMemoryProvider>{children}</FocusMemoryProvider>
      </div>
      <BottomNav />
    </div>
  );
}

/**
 * Sends signed-out visitors to the login page, and people without a username to /welcome. This does not protect data: a layout is not
 * rendered again when you move between its pages, so every page and action also calls
 * requireUserId() before it touches the database.
 */
async function SignInCheck() {
  let isComplete: boolean;
  try {
    ({ isComplete } = await requireAccount());
  } catch (error) {
    // A redirect is an error too, and has to go on to Next.js.
    unstable_rethrow(error);
    // The database is out of reach. An error from here would replace the whole page, while the
    // same error from the page below keeps the navigation and offers "Try again".
    return null;
  }
  if (!isComplete) redirect("/welcome");
  return null;
}

/** Tells the student on every page when a reminder's time comes. */
async function Reminders() {
  let data: Awaited<ReturnType<typeof loadReminders>>;
  try {
    data = await loadReminders();
  } catch (error) {
    unstable_rethrow(error);
    // The page works without them, and says itself when the database is out of reach.
    return null;
  }
  return <ReminderNotices {...data} />;
}
