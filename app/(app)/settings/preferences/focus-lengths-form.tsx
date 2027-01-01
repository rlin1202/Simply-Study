"use client";

import { useState } from "react";
import { toast } from "sonner";

import { FormError, SubmitButton } from "@/components/auth/form-parts";
import { FocusLengthFields, useLengthFields } from "@/components/focus-length-fields";
import { actionError } from "@/lib/action-error";
import { changedFields } from "@/lib/changed-fields";
import type { FocusLengths } from "@/lib/focus/lengths";

import { setFocusLengthsAction } from "./actions";

export function FocusLengthsForm({ saved }: { saved: FocusLengths }) {
  const fields = useLengthFields(saved);
  /** What the server had when the fields were last filled in. */
  const [known, setKnown] = useState(saved);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    const lengths = fields.read();
    if (!lengths) return;
    setError(null);
    setIsSaving(true);
    try {
      const result = await setFocusLengthsAction(changedFields(known, lengths));
      if (!result.ok) return setError(result.error);
      // Another tab may have changed one that wasn't touched here.
      setKnown(result.lengths);
      fields.fill(result.lengths);
      toast.success("Focus lengths saved");
    } catch (reason) {
      setError(actionError(reason, "That didn't save. Check your connection and try again."));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={save} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-extrabold">Focus timer</h2>
        <p className="text-sm text-muted-foreground">
          What a new session starts with. You can still change it each time.
        </p>
      </div>
      <FormError>{error}</FormError>
      <FocusLengthFields state={fields} isSaving={isSaving} />
      <SubmitButton pending={isSaving} className="md:w-auto md:self-start">
        Save
      </SubmitButton>
    </form>
  );
}
