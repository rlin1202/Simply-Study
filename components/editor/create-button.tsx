"use client";

import { LoaderCircleIcon, type LucideIcon, PlusIcon } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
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
import { APP_UPDATED, isAppUpdated } from "@/lib/action-error";

const UPDATED = { title: "Nothing was created", text: APP_UPDATED };
const NO_ANSWER = {
  title: "Nothing was created",
  text: "We didn't get an answer. Check your connection and try again.",
};

/**
 * Runs an action that opens a new note or entry, or shows the message that it returns. React
 * keeps a click on a form from before it has loaded, and runs it then.
 */
export function CreateButton({
  action,
  label,
  icon,
  iconLabel,
  variant,
}: {
  action: () => Promise<string>;
  label: string;
  /** Instead of the plus. */
  icon?: LucideIcon;
  /** For a small button that shows only its icon: what makes its name different from the others. */
  iconLabel?: string;
  variant?: "default" | "outline";
}) {
  const id = useId();
  const [refusal, setRefusal] = useState<{ title: string; text: string } | null>(null);
  // Next.js keeps a page that was left, but the message is old news by then.
  useLayoutEffect(() => () => setRefusal(null), []);

  async function create() {
    try {
      setRefusal({ title: "There is no room for another one", text: await action() });
    } catch (error) {
      // Opening the page arrives as an error too.
      unstable_rethrow(error);
      setRefusal(isAppUpdated(error) ? UPDATED : NO_ANSWER);
    }
  }

  return (
    <>
      <form action={create}>
        <SubmitButton id={id} label={label} icon={icon} iconLabel={iconLabel} variant={variant} />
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
              <AlertDialogTitle>{refusal.title}</AlertDialogTitle>
              <AlertDialogDescription>{refusal.text}</AlertDialogDescription>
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
  icon = PlusIcon,
  iconLabel,
  variant,
}: {
  id: string;
  label: string;
  icon?: LucideIcon;
  iconLabel?: string;
  variant?: "default" | "outline";
}) {
  const { pending } = useFormStatus();
  const Icon = pending ? LoaderCircleIcon : icon;
  if (iconLabel) {
    return (
      <Button
        id={id}
        type="submit"
        variant="ghost"
        size="icon"
        title={label}
        aria-label={`${label}: ${iconLabel}`}
        disabled={pending}
        aria-busy={pending}
      >
        <Icon aria-hidden className={pending ? "motion-safe:animate-spin" : undefined} />
      </Button>
    );
  }
  return (
    <Button id={id} type="submit" variant={variant} disabled={pending} aria-busy={pending}>
      <Icon aria-hidden className={pending ? "motion-safe:animate-spin" : undefined} />
      {label}
    </Button>
  );
}
