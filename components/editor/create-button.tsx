"use client";

import { LoaderCircleIcon, PlusIcon } from "lucide-react";
import { useId, useLayoutEffect, useState } from "react";
import { useFormStatus } from "react-dom";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/**
 * Runs an action that creates something and opens it, or shows the message that it returns. React
 * keeps a click on a form from before it has loaded, and runs it then.
 */
export function CreateButton({
  action,
  label,
  variant,
}: {
  action: () => Promise<string>;
  label: string;
  variant?: "default" | "outline";
}) {
  const id = useId();
  const [refusal, setRefusal] = useState<string | null>(null);
  // Next.js keeps a page that was left, but the message is old news by then.
  useLayoutEffect(() => () => setRefusal(null), []);

  return (
    <>
      <form action={async () => setRefusal(await action())}>
        <SubmitButton id={id} label={label} variant={variant} />
      </form>
      {/* A dialog, because the button is often in the page's header, which has no room for text. */}
      {refusal && (
        <AlertDialog open onOpenChange={() => setRefusal(null)}>
          <AlertDialogContent
            onCloseAutoFocus={(event) => {
              // The button was disabled while it worked, and that dropped the focus.
              event.preventDefault();
              document.getElementById(id)?.focus();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>There is no room for another one</AlertDialogTitle>
              <AlertDialogDescription>{refusal}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>OK</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

function SubmitButton({
  id,
  label,
  variant,
}: {
  id: string;
  label: string;
  variant?: "default" | "outline";
}) {
  const { pending } = useFormStatus();
  const Icon = pending ? LoaderCircleIcon : PlusIcon;
  return (
    <Button id={id} type="submit" variant={variant} disabled={pending} aria-busy={pending}>
      <Icon aria-hidden className={pending ? "motion-safe:animate-spin" : undefined} />
      {label}
    </Button>
  );
}
