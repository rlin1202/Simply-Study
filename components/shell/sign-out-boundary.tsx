"use client";

import { catchError } from "next/error";

import { Button } from "@/components/ui/button";

/**
 * Around a sign-out form, for a tab from before an update of the app or a server that can't be
 * reached. Without it the whole page would become an error that doesn't say who is signed in. It
 * leaves the action on the form, so the button still works before JavaScript has loaded.
 */
export const SignOutBoundary = catchError(() => (
  <div role="alert" className="flex flex-col items-start gap-2 text-sm">
    <p>You&apos;re still signed in. Reload the page, then sign out again.</p>
    <Button variant="outline" onClick={() => window.location.reload()}>
      Reload
    </Button>
  </div>
));
