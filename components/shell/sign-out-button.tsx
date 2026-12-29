"use client";

import { cn } from "cn";
import { LoaderCircleIcon, LogOutIcon } from "lucide-react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";

import { keepIfOffline } from "./keep-if-offline";
import { sidebarLineIcon, sidebarRow } from "./nav-links";
import { SignOutBoundary } from "./sign-out-boundary";

/** A form, so signing out works even before the page's JavaScript has loaded. */
export function SignOutButton() {
  return (
    <SignOutBoundary>
      <form action={signOut} onSubmit={keepIfOffline}>
        <SubmitButton />
      </form>
    </SignOutBoundary>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="ghost"
      className={sidebarRow}
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? (
        <LoaderCircleIcon aria-hidden className={cn(sidebarLineIcon, "motion-safe:animate-spin")} />
      ) : (
        <LogOutIcon aria-hidden className={sidebarLineIcon} />
      )}
      Sign out
    </Button>
  );
}
