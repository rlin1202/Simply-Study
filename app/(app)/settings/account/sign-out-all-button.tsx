"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useFormStatus } from "react-dom";

import { keepIfOffline } from "@/components/shell/keep-if-offline";
import { SignOutBoundary } from "@/components/shell/sign-out-boundary";
import { Button } from "@/components/ui/button";
import { signOutEverywhere } from "@/lib/auth/actions";

export function SignOutAllButton() {
  return (
    <SignOutBoundary>
      <form action={signOutEverywhere} onSubmit={keepIfOffline}>
        <Submit />
      </form>
    </SignOutBoundary>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" disabled={pending} aria-busy={pending}>
      {pending && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
      Sign out all
    </Button>
  );
}
