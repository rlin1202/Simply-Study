import { CheckIcon, CircleAlertIcon, CloudOffIcon, LoaderCircleIcon } from "lucide-react";

import type { AutosaveStatus } from "@/lib/autosave/autosaver";

const NOT_SAVED = { text: "Not saved", icon: CircleAlertIcon };

const LABELS = {
  saved: { text: "Saved", icon: CheckIcon },
  saving: { text: "Saving…", icon: LoaderCircleIcon },
  retrying: { text: "Saved locally — retrying", icon: CloudOffIcon },
  "signed-out": { text: "Saved locally", icon: CloudOffIcon },
  rejected: NOT_SAVED,
  conflict: NOT_SAVED,
  missing: NOT_SAVED,
  full: NOT_SAVED,
} as const;

/** The live region stays in the page and only its text changes, or it would not be read out. */
export function SaveStatus({ status, hasBackup }: { status: AutosaveStatus; hasBackup: boolean }) {
  const isLocalOnly = status === "retrying" || status === "signed-out";
  const { text, icon: Icon } = isLocalOnly && !hasBackup ? NOT_SAVED : LABELS[status];
  return (
    <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {text}
    </p>
  );
}
