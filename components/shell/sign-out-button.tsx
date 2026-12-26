"use client";

import { LoaderCircleIcon, LogOutIcon } from "lucide-react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";

/** A form, so signing out works even before the page's JavaScript has loaded. */
export function SignOutButton() {
  return (
    <form action={signOut}>
      <SubmitButton />
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="ghost"
      className="w-full justify-start px-3 font-normal"
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? (
        <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
      ) : (
        <LogOutIcon aria-hidden />
      )}
      Sign out
    </Button>
  );
}
