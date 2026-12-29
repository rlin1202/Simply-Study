import { AppPage } from "@/components/shell/app-page";

import { SettingsTabs } from "./settings-tabs";

/**
 * Each tab is a page of its own, so opening one loads only its data. It has no title here, because
 * that would take "| Simply Study" away from the titles of the tabs.
 */
export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <AppPage title="Settings">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <SettingsTabs />
        {children}
      </div>
    </AppPage>
  );
}
