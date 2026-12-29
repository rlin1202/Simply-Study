import { SEND_TIMEOUT_MS, type Email, type EmailService } from "./types";

/** Resend's HTTP API. It is one request, so it needs no package. */
export function resend(apiKey: string, from: string): EmailService {
  return {
    name: "Resend",
    async send({ to, subject, text, html }: Email) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      // The response can repeat the address, so only the status goes into the logs.
      if (!response.ok) throw new Error(`Resend refused the email (${response.status}).`);
    },
  };
}
