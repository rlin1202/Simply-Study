"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useLayoutEffect, useState } from "react";

import { useEmailCheck } from "@/components/auth/use-email-check";
import { Button } from "@/components/ui/button";
import { actionError } from "@/lib/action-error";
import { postAuth, TOO_MANY_ATTEMPTS, TRY_AGAIN } from "@/lib/auth/client";

import { canEmailMeAction } from "./actions";
import { SettingRow } from "./setting-row";

const ENOUGH_LINKS =
  "We already sent you 5 emails, so this one wasn't sent. Check your spam folder, or try again in an hour.";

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
    // Past the limit no email goes out, and Better Auth's answer doesn't say so.
    try {
      if (!(await canEmailMeAction())) {
        setStatus("idle");
        setError(ENOUGH_LINKS);
        return;
      }
    } catch (reason) {
      setStatus("idle");
      setError(actionError(reason, TRY_AGAIN));
      return;
    }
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
