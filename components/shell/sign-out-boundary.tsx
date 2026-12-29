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
    {/* The answer can also get lost after the session has ended. */}
    <p>You may still be signed in. Reload the page to check, then sign out again.</p>
    <Button variant="outline" onClick={() => window.location.reload()}>
      Reload
    </Button>
  </div>
));
