"use client";

import { LoaderCircleIcon, PlusIcon } from "lucide-react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

/** Runs an action that creates something and opens it. A form also works before React loads. */
export function CreateButton({ action, label }: { action: () => Promise<void>; label: string }) {
  return (
    <form action={action}>
      <SubmitButton label={label} />
    </form>
  );
}

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  const Icon = pending ? LoaderCircleIcon : PlusIcon;
  return (
    <Button type="submit" disabled={pending} aria-busy={pending}>
      <Icon aria-hidden className={pending ? "motion-safe:animate-spin" : undefined} />
      {label}
    </Button>
  );
}
