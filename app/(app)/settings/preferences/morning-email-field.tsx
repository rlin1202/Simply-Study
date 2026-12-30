"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/auth/form-parts";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { actionError } from "@/lib/action-error";

import { setMorningEmailAction } from "./actions";

export function MorningEmailField({ saved }: { saved: boolean }) {
  const id = useId();
  // Shows the choice at once. If the server refuses it, React goes back to `saved` by itself.
  const [isOn, showOn] = useOptimistic(saved);
  const [error, setError] = useState<string | null>(null);
  const [, startSaving] = useTransition();

  function save(next: boolean) {
    setError(null);
    startSaving(async () => {
      showOn(next);
      try {
        const result = await setMorningEmailAction(next);
        if (result.ok) toast.success(next ? "Morning email turned on" : "Morning email turned off");
        else setError(result.error);
      } catch (reason) {
        setError(actionError(reason, "That didn't save. Check your connection and try again."));
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <FormError>{error}</FormError>
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          checked={isOn}
          onCheckedChange={(checked) => save(checked === true)}
          aria-describedby={`${id}-hint`}
          className="mt-0.5"
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor={id}>Morning email</Label>
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            Comes shortly after 7 AM, with the tasks due today and in the next two days, and those
            that became late since the last morning. With nothing due, there is no email.
          </p>
        </div>
      </div>
    </div>
  );
}
