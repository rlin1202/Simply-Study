"use client";

import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { rememberTimezone } from "@/lib/auth/timezone";

const PROVIDERS = [
  { id: "google", label: "Continue with Google" },
  { id: "github", label: "Continue with GitHub" },
] as const;

type ProviderId = (typeof PROVIDERS)[number]["id"];

/** Asks the server for the provider's sign-in page. The server also sets the state cookie. */
async function requestSignInUrl(provider: ProviderId): Promise<string> {
  const response = await fetch("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider, callbackURL: "/", errorCallbackURL: "/login" }),
  });
  if (!response.ok) throw new Error(`Sign-in could not start (${response.status})`);
  const { url } = (await response.json()) as { url: string };
  return url;
}

export function SignInButtons() {
  const [pending, setPending] = useState<ProviderId | null>(null);
  const [failed, setFailed] = useState(false);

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
    setFailed(false);
    try {
      rememberTimezone();
      window.location.assign(await requestSignInUrl(provider));
    } catch {
      setPending(null);
      setFailed(true);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {failed && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          Sign-in couldn&apos;t start. Check your connection and try again.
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
