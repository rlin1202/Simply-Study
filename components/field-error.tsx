"use client";

import { useState } from "react";

/**
 * The form moves the focus to the first wrong field, which reads its error. If the focus was there
 * already, nothing moves, so that one error is an alert. Show the error before the focus moves. As alerts, all of them would be read.
 */
export function FieldError({ inputId, children }: { inputId: string; children: string }) {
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
