import { gmail } from "./gmail";
import { resend } from "./resend";
import type { Email, EmailService } from "./types";

export { EmailServiceDown } from "./types";
export type { Email };

/**
 * The service whose settings are filled in, or null. Resend comes first, so moving from Gmail to
 * Resend only takes adding its two settings.
 */
export function emailService(): EmailService | null {
  const { RESEND_API_KEY, EMAIL_FROM, GMAIL_USER, GMAIL_APP_PASSWORD } = process.env;
  if (RESEND_API_KEY && EMAIL_FROM) return resend(RESEND_API_KEY, EMAIL_FROM);
  if (GMAIL_USER && GMAIL_APP_PASSWORD) return gmail(GMAIL_USER, GMAIL_APP_PASSWORD);
  return null;
}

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
  return emailService() !== null || isLocalServer();
}

export async function sendEmail(email: Email): Promise<void> {
  const service = emailService();
  if (service) return service.send(email);

  // Never print a link online: anyone who can read the logs could use it.
  if (!isLocalServer()) throw new Error("The settings for Gmail or Resend are not set.");
  console.info(`\n--- Email to ${email.to} ---\n${email.subject}\n\n${email.text}\n---\n`);
}
