import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";

import type { ActionError } from "./result";

/** The end of the form of a card or a question: an error that belongs to no field, and the buttons. */
export function FormButtons({
  noun,
  isNew,
  isSaving,
  error,
  onSaveAndGoOn,
}: {
  noun: string;
  isNew: boolean;
  isSaving: boolean;
  error: ActionError | null;
  onSaveAndGoOn: () => void;
}) {
  return (
    <>
      {error && !error.field && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          {error.error}
        </Alert>
      )}
      <DialogFooter>
        {isNew && (
          <Button type="button" variant="outline" onClick={onSaveAndGoOn}>
            Add and write another
          </Button>
        )}
        <Button type="submit" aria-busy={isSaving}>
          {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
          {isNew ? `Add ${noun.toLowerCase()}` : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}
