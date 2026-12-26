"use client";

import { useId, useOptimistic, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/auth/form-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useNow } from "@/lib/hooks/use-now";
import { haveSameClock, timezoneLabel, type TimezoneGroup } from "@/lib/settings/timezones";

import { updateTimezoneAction } from "./actions";

const never = () => () => {};
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function TimezoneField({ saved, groups }: { saved: string; groups: TimezoneGroup[] }) {
  const id = useId();
  // Shows the choice at once. If the server refuses it, React goes back to `saved` by itself.
  const [timezone, showTimezone] = useOptimistic(saved);
  const [error, setError] = useState<string | null>(null);
  const [, startSaving] = useTransition();
  const now = useNow();
  // Only the browser knows this, so it is null in the server's HTML.
  const device = useSyncExternalStore<string | null>(never, deviceTimezone, () => null);
  const isElsewhere = device !== null && now !== null && !haveSameClock(device, timezone, now);

  function save(next: string) {
    setError(null);
    startSaving(async () => {
      showTimezone(next);
      try {
        const result = await updateTimezoneAction(next);
        if (result.ok) toast.success("Timezone saved");
        else setError(result.error);
      } catch {
        setError("That didn't save. Check your connection and try again.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <FormError>{error}</FormError>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={id}>Your timezone</Label>
        <Select value={timezone} onValueChange={save}>
          <SelectTrigger id={id} aria-describedby={`${id}-hint`}>
            {/* Given as text, or the server's HTML would show an empty field. */}
            <SelectValue>{timezoneLabel(timezone)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {groups.map(({ region, zones }) => (
              <SelectGroup key={region}>
                <SelectLabel>{region}</SelectLabel>
                {zones.map(({ name, label }) => (
                  <SelectItem key={name} value={name}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          Used for due dates and the calendar. Changing it never moves a deadline, it only shows it
          in your local time.
        </p>
      </div>
      {isElsewhere && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="min-w-0 flex-1 basis-48 text-sm">
            This device is set to {timezoneLabel(device)} time.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              save(device);
              // This button goes away, and the keyboard focus would be lost with it.
              document.getElementById(id)?.focus();
            }}
          >
            Use {timezoneLabel(device)}
          </Button>
        </div>
      )}
    </div>
  );
}
