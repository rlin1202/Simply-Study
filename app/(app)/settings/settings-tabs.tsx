import { LinkTabs } from "@/components/link-tabs";

const TABS = [
  { href: "/settings/profile", label: "Profile" },
  { href: "/settings/preferences", label: "Preferences" },
  { href: "/settings/tags", label: "Tags" },
  { href: "/settings/account", label: "Account" },
] as const;

export const SettingsTabs = () => <LinkTabs label="Settings" tabs={TABS} />;
