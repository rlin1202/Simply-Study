"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { FormError, SubmitButton } from "@/components/auth/form-parts";
import { actionError } from "@/lib/action-error";

import { turnOffMorningEmailAction } from "./actions";

const BAD_LINK = "This link doesn't work. Sign in and turn the email off in Settings.";

export function TurnOffForm({ token }: { token: string }) {
  const [isOff, setIsOff] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const done = useRef<HTMLParagraphElement>(null);

  // The button is gone then, and the keyboard focus with it.
  useEffect(() => {
    if (isOff) done.current?.focus();
  }, [isOff]);

  if (isOff) {
    return (
      <p ref={done} tabIndex={-1} className="text-sm">
        The morning email is off.
      </p>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          try {
            const { ok } = await turnOffMorningEmailAction(token);
            if (ok) setIsOff(true);
            else setError(BAD_LINK);
          } catch (reason) {
            setError(actionError(reason, "That didn't work. Check your connection and try again."));
          }
        });
      }}
    >
      <FormError>{error}</FormError>
      <SubmitButton pending={isPending}>Turn it off</SubmitButton>
    </form>
  );
}
