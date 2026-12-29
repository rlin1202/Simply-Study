"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** The email goes out after the answer, and gives up after 10 seconds without one. */
const LOOK_AGAIN_MS = [3_000, 12_000];

/**
 * Loads the notice of <EmailAccounts> again after an email was asked for, in case it is the first
 * one to fail. `emailsAskedFor` counts them, so asking again starts the wait again.
 */
export function useEmailCheck(emailsAskedFor: number) {
  const { refresh } = useRouter();
  useEffect(() => {
    if (emailsAskedFor === 0) return;
    const timers = LOOK_AGAIN_MS.map((ms) => setTimeout(refresh, ms));
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [emailsAskedFor, refresh]);
}
