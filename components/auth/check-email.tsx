"use client";

import { MailIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** The email goes out after the answer, and gives up after 10 seconds without one. */
const LOOK_AGAIN_MS = [3_000, 12_000];

/** Replaces a form after it worked. The form had the keyboard focus, so this takes it over. */
export function CheckEmail({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);

  // Loads the notice of <EmailAccounts> again, in case this email was the first one to fail.
  const { refresh } = useRouter();
  useEffect(() => {
    const timers = LOOK_AGAIN_MS.map((ms) => setTimeout(refresh, ms));
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [refresh]);

  return (
    <div ref={ref} tabIndex={-1} className="flex flex-col gap-3 outline-offset-4">
      <h2 className="flex items-center gap-2 text-lg font-extrabold">
        <MailIcon aria-hidden className="size-4 shrink-0" />
        Check your email
      </h2>
      <div className="flex flex-col gap-3 text-sm">{children}</div>
    </div>
  );
}
