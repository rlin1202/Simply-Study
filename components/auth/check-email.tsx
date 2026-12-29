"use client";

import { MailIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { useEmailCheck } from "./use-email-check";

/** Replaces a form after it worked. The form had the keyboard focus, so this takes it over. */
export function CheckEmail({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  useEmailCheck(1);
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
