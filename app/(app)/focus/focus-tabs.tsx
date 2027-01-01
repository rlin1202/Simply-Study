import { LinkTabs } from "@/components/link-tabs";

const TABS = [
  { href: "/focus", label: "Timer" },
  { href: "/focus/history", label: "History" },
] as const;

/** A running session hides them with the rest of the navigation. */
export const FocusTabs = () => (
  <LinkTabs label="Focus" tabs={TABS} className="mx-auto mb-6 w-full max-w-5xl focus-mode:hidden" />
);
