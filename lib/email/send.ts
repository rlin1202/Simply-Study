/**
 * Sends email through Resend's HTTP API. It is one request, so it needs no package, and changing
 * the service means changing only this file.
 */

export interface Email {
  to: string;
  subject: string;
  /** Plain text only. HTML would need escaping, because some of it comes from strangers. */
  text: string;
}

const TIMEOUT_MS = 10_000;

function isLocalServer(): boolean {
  // Vercel always sets VERCEL, so a wrong BETTER_AUTH_URL there cannot turn on printing links.
  if (process.env.VERCEL) return false;
  const url = process.env.BETTER_AUTH_URL;
  return URL.canParse(url ?? "") && new URL(url!).hostname === "localhost";
}

/**
 * Email and password accounts are switched off when this is false. Online without credentials,
 * nobody would get the link that makes their account work.
 */
export function canSendEmail(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM) || isLocalServer();
}

export async function sendEmail({ to, subject, text }: Email): Promise<void> {
  const { RESEND_API_KEY: apiKey, EMAIL_FROM: from } = process.env;
  if (!apiKey || !from) {
    // Never print a link online: anyone who can read the logs could use it.
    if (!isLocalServer()) throw new Error("RESEND_API_KEY and EMAIL_FROM are not set.");
    console.info(`\n--- Email to ${to} ---\n${subject}\n\n${text}\n---\n`);
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // The response can repeat the address, so only the status goes into the logs.
  if (!response.ok) throw new Error(`Resend refused the email (${response.status}).`);
}
