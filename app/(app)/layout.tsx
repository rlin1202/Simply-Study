import { BottomNav, NavLinks } from "@/components/shell/nav-links";
import { ThemeSwitcher } from "@/components/shell/theme-switcher";

/** The shell around every signed-in page. The (app) folder groups routes without changing URLs. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-4 overflow-y-auto border-r border-sidebar-border bg-sidebar p-4 text-sidebar-foreground lg:flex">
        <p className="px-3 text-base font-semibold">Simply Study</p>
        <NavLinks />
        <div className="mt-auto">
          <ThemeSwitcher />
        </div>
      </aside>
      {/* The bottom padding keeps the end of the page clear of the fixed bar on phones. */}
      <div className="flex min-w-0 flex-1 flex-col max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))]">
        {children}
      </div>
      <BottomNav />
    </div>
  );
}
