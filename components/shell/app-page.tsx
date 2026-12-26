import { NavDrawer } from "./nav-drawer";

/**
 * The frame of every signed-in page. It owns the page's only <h1>, which sits in the top bar
 * on small screens and above the content on large ones. In focus mode the session brings its own
 * bar and heading, and gets the whole window.
 */
export function AppPage({
  title,
  action,
  children,
}: {
  title: string;
  /** The page's main button, such as "New task". */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col lg:p-6 focus-mode:max-w-none focus-mode:p-0"
    >
      <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-border bg-background px-2 lg:static lg:border-b-0 lg:px-0 focus-mode:hidden">
        <NavDrawer />
        <h1 className="min-w-0 flex-1 truncate text-xl font-extrabold tracking-tight lg:text-3xl">{title}</h1>
        {action}
      </header>
      <div className="flex flex-1 flex-col p-4 md:p-6 lg:px-0 lg:pb-0 focus-mode:p-0">{children}</div>
    </main>
  );
}
