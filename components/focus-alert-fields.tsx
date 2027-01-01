"use client";

import { useId, useState, useSyncExternalStore } from "react";

import { FormError } from "@/components/auth/form-parts";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { changeAlertSettings, useAlertSettings } from "@/lib/focus/alert-settings";
import { prepareChime, playChime } from "@/lib/focus/chime";
import { allowNotifications, canNotify, mayNotify } from "@/lib/focus/notification";

const never = () => () => {};

/** What happens when a phase ends. Shown where a session starts, and under Preferences. */
export function FocusAlertFields() {
  const id = useId();
  const { chime, notification } = useAlertSettings();
  // Only the browser knows, and it can take the permission back at any time.
  const isPossible = useSyncExternalStore(never, canNotify, () => false);
  const isAllowed = useSyncExternalStore(never, mayNotify, () => false);
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeChime(next: boolean) {
    changeAlertSettings({ chime: next });
    if (!next) return;
    // Lets the student hear it, and check the volume.
    prepareChime();
    playChime("break").catch(() => {});
  }

  async function changeNotification(next: boolean) {
    setError(null);
    if (!next) return changeAlertSettings({ notification: false });
    if (isAsking) return;
    setIsAsking(true);
    try {
      const problem = await allowNotifications();
      setError(problem);
      if (!problem) changeAlertSettings({ notification: true });
    } catch {
      setError("Notifications couldn't be turned on. Check your connection and try again.");
    } finally {
      setIsAsking(false);
    }
  }

  return (
    <div className="flex flex-col gap-4" role="group" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-lg font-extrabold">
        When a focus phase ends
      </h2>
      <FormError>{error}</FormError>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Checkbox
            id={`${id}-chime`}
            checked={chime}
            onCheckedChange={(checked) => changeChime(checked === true)}
          />
          <Label htmlFor={`${id}-chime`}>Play a soft chime</Label>
        </div>
        {isPossible && (
          <div className="flex items-center gap-3">
            <Checkbox
              id={`${id}-notification`}
              checked={notification && isAllowed}
              aria-busy={isAsking}
              onCheckedChange={(checked) => changeNotification(checked === true)}
            />
            <Label htmlFor={`${id}-notification`}>Show a notification</Label>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        For this browser, while the Focus page is open. Your phone can silence it while its screen is
        off.
      </p>
    </div>
  );
}
