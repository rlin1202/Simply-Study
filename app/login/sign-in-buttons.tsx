"use client";

import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authProblem, openPage, requestSignInUrl } from "@/lib/auth/client";
import { rememberTimezone } from "@/lib/auth/timezone";

const PROVIDERS = [
  { id: "google", label: "Continue with Google" },
  { id: "github", label: "Continue with GitHub" },
] as const;

type ProviderId = (typeof PROVIDERS)[number]["id"];

export function SignInButtons() {
  const [pending, setPending] = useState<ProviderId | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Pressing Back from the provider can restore this page as it was, still waiting.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(null);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function signIn(provider: ProviderId) {
    // The buttons stay enabled, because disabling one would drop the keyboard focus.
    if (pending !== null) return;
    setPending(provider);
    setProblem(null);
    rememberTimezone();
    const { error, data } = await requestSignInUrl(provider);
    if (!error) return openPage(data.url);
    setPending(null);
    setProblem(authProblem(error));
  }

  return (
    <div className="flex flex-col gap-3">
      {problem && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          {problem}
        </Alert>
      )}
      {PROVIDERS.map(({ id, label }) => (
        <Button
          key={id}
          variant="outline"
          size="lg"
          className="w-full"
          aria-busy={pending === id}
          onClick={() => signIn(id)}
        >
          {pending === id && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
          {label}
        </Button>
      ))}
    </div>
  );
}
