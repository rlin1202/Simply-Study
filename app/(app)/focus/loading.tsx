import { AppPage } from "@/components/shell/app-page";

import { FocusSkeleton } from "./focus-skeleton";

export default function FocusLoading() {
  return (
    <AppPage title="Focus">
      <FocusSkeleton />
    </AppPage>
  );
}
