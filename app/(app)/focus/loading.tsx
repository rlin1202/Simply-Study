import { AppPage } from "@/components/shell/app-page";

import { FocusSkeleton } from "./focus-skeleton";
import { FocusTabs } from "./focus-tabs";

export default function FocusLoading() {
  return (
    <AppPage title="Focus">
      <FocusTabs />
      <FocusSkeleton />
    </AppPage>
  );
}
