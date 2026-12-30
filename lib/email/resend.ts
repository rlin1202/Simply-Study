import { EmailServiceDown, SEND_TIMEOUT_MS, type Email, type EmailService, unsubscribeHeader } from "./types";

/** Resend's HTTP API. It is one request, so it needs no package. */
export function resend(apiKey: string, from: string): EmailService {
  return {
    name: "Resend",
    async send(email: Email) {
      const { to, subject, text, html } = email;
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text, html, headers: unsubscribeHeader(email) }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      }).catch((error: Error) => {
        throw new EmailServiceDown(`Resend didn't answer (${error.name}).`);
      });
      // The response can repeat the address, so only the status goes into the logs.
      if (response.ok) return;
      const message = `Resend refused the email (${response.status}).`;
      // These two are about the email itself. The rest are about our key, our limit or Resend.
      const isAboutThisEmail = response.status === 400 || response.status === 422;
      throw isAboutThisEmail ? new Error(message) : new EmailServiceDown(message);
    },
  };
}
