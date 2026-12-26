"use client";

import { LoaderCircleIcon, PlusIcon } from "lucide-react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

/** Runs an action that creates something and opens it. A form also works before React loads. */
export function CreateButton({
  action,
  label,
  variant,
}: {
  action: () => Promise<void>;
  label: string;
  variant?: "default" | "outline";
}) {
  return (
    <form action={action}>
      <SubmitButton label={label} variant={variant} />
    </form>
  );
}

function SubmitButton({ label, variant }: { label: string; variant?: "default" | "outline" }) {
  const { pending } = useFormStatus();
  const Icon = pending ? LoaderCircleIcon : PlusIcon;
  return (
    <Button type="submit" variant={variant} disabled={pending} aria-busy={pending}>
      <Icon aria-hidden className={pending ? "motion-safe:animate-spin" : undefined} />
      {label}
    </Button>
  );
}
