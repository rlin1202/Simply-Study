"use client";

import { cn } from "cn";
import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import { useId, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** A text field with its label, hint and error, tied together for screen readers. */
export function Field({
  label,
  hint,
  error,
  action,
  ...input
}: {
  label: string;
  hint?: string;
  error?: string;
  /** A button at the right end of the field. The input needs padding to leave room for it. */
  action?: React.ReactNode;
} & React.ComponentProps<"input">) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...input}
        />
        {action}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && <FieldError inputId={id}>{error}</FieldError>}
    </div>
  );
}

/**
 * The form moves the focus to the first wrong field, which reads its error. If the focus was there
 * already, nothing moves, so that one error is an alert. As alerts, all of them would be read.
 */
function FieldError({ inputId, children }: { inputId: string; children: string }) {
  const [hasFocus] = useState(() => document.activeElement?.id === inputId);
  return (
    <p
      id={`${inputId}-error`}
      role={hasFocus ? "alert" : undefined}
      className="text-sm text-status-danger"
    >
      {children}
    </p>
  );
}

export function FormError({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      {children}
    </Alert>
  );
}

/** Stays enabled while it works, because disabling a button drops the keyboard focus. */
export function SubmitButton({
  pending,
  className,
  children,
}: {
  pending: boolean;
  className?: string;
  children: string;
}) {
  return (
    <Button type="submit" size="lg" className={cn("w-full", className)} aria-busy={pending}>
      {pending && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
      {children}
    </Button>
  );
}
