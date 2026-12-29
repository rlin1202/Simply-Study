"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useLayoutEffect, useState } from "react";

import { useEmailCheck } from "@/components/auth/use-email-check";
import { Button } from "@/components/ui/button";
import { postAuth, TOO_MANY_ATTEMPTS, TRY_AGAIN } from "@/lib/auth/client";

import { SettingRow } from "./setting-row";

/**
 * Sends the link from "Forgot password?". Reading the inbox proves who is asking, so a borrowed
 * laptop is not enough, and people who joined with Google or GitHub can set a first password.
 */
export function PasswordLink({ email }: { email: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [linksSent, setLinksSent] = useState(0);
  useEmailCheck(linksSent);

  // Next.js hides a page that was left and keeps its state. Without this, coming back tomorrow
  // would still say that the link is on its way.
  useLayoutEffect(
    () => () => {
      setStatus("idle");
      setError(null);
      setLinksSent(0);
    },
    [],
  );

  async function send() {
    if (status === "sending") return;
    setError(null);
    setStatus("sending");
    const problem = await postAuth("/request-password-reset", { email });
    setStatus(problem ? "idle" : "sent");
    if (!problem) setLinksSent((count) => count + 1);
    else setError(problem === "TOO_MANY_REQUESTS" ? TOO_MANY_ATTEMPTS : TRY_AGAIN);
  }

  return (
    <SettingRow
      title="Password"
      action={
        <Button variant="outline" onClick={send} aria-busy={status === "sending"}>
          {status === "sending" && (
            <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
          )}
          {status === "sent" ? "Send again" : "Send link"}
        </Button>
      }
    >
      <p>We email you a link to set a new password. Using it signs you out everywhere.</p>
      {/* Always present, because screen readers only announce changes inside a known region. */}
      <p role="status" className="text-foreground">
        {status === "sent" && "The link is on its way. It works for an hour."}
      </p>
      {error && (
        <p role="alert" className="text-status-danger">
          {error}
        </p>
      )}
    </SettingRow>
  );
}
