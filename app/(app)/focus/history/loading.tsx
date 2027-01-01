import { AppPage } from "@/components/shell/app-page";

import { FocusTabs } from "../focus-tabs";
import { HistorySkeleton } from "./history-skeleton";

export default function HistoryLoading() {
  return (
    <AppPage title="Focus">
      <FocusTabs />
      <HistorySkeleton />
    </AppPage>
  );
}
