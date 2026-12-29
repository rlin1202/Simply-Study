"use client";

import { useEffect } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { RetryButton } from "@/components/shell/retry-button";

/** Shown when a page outside the signed-in app fails to load, such as /welcome. */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);

  return (
    <AuthCard
      title="Something went wrong"
      description="This page couldn't load. The problem is on our side, so try again in a moment."
    >
      <RetryButton className="self-start" retry={retry} />
    </AuthCard>
  );
}
