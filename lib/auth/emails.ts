import { takeAttempt } from "@/db/queries/rate-limits";
import { sendEmail, type Email } from "@/lib/email/send";

/** Per inbox, so nobody can use our forms to flood someone else's. */
const INBOX_LIMIT = { action: "email", max: 5, windowMs: 60 * 60 * 1000 };

async function sendLimited(email: Email): Promise<void> {
  if (await takeAttempt(INBOX_LIMIT, email.to)) await sendEmail(email);
}

const pageUrl = (path: string) => new URL(path, process.env.BETTER_AUTH_URL).href;

/*
 * Anyone can type any address into the sign-up form, so these emails go to strangers too. They
 * include the username, which can only hold letters, numbers and underscores, and never the
 * names, which could carry an advert or a link.
 */

export function sendVerificationLink(to: string, username: string, verifyUrl: string) {
  const url = new URL(verifyUrl);
  // Better Auth would lead to whatever page the request named, or to "/".
  url.searchParams.set("callbackURL", "/login?verified=1");
  return sendLimited({
    to,
    subject: "Confirm your email for Simply Study",
    text: `Someone used this address to create the Simply Study account "${username}".

If that was you, open this link within an hour to confirm your email:
${url}

If you didn't choose the username "${username}", don't open the link. Without it, the account can't be used and is deleted.`,
  });
}

export function sendAlreadyRegistered(to: string) {
  return sendLimited({
    to,
    subject: "You already have a Simply Study account",
    text: `Someone tried to create a Simply Study account with this address, but you already have one.

Sign in: ${pageUrl("/login")}
Set a new password: ${pageUrl("/forgot-password")}

If this wasn't you, you can ignore this email. Nothing has changed.`,
  });
}

export function sendPasswordResetLink(to: string, token: string) {
  const url = new URL(pageUrl("/reset-password"));
  url.searchParams.set("token", token);
  return sendLimited({
    to,
    subject: "Set a new password for Simply Study",
    text: `Open this link within an hour to set a new password. It works once:
${url}

If you didn't ask for this, you can ignore this email. Your password hasn't changed.`,
  });
}
