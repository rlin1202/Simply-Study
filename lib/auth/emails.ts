import { markEmailDown, markEmailWorking } from "@/db/queries/email-status";
import { giveBackAttempt, hasAttemptLeft, takeAttempt } from "@/db/queries/rate-limits";
import { renderEmail, type Message } from "@/lib/email/render";
import { EmailServiceDown, sendEmail } from "@/lib/email/send";
import { timezoneLabel } from "@/lib/settings/timezones";

/** Per inbox, so nobody can use our forms to flood someone else's. */
const INBOX_LIMIT = { action: "email", max: 5, windowMs: 60 * 60 * 1000 };

/** Only for someone's own address: for any other it would tell whether emails go there. */
export const canEmailAgain = (ownEmail: string) => hasAttemptLeft(INBOX_LIMIT, ownEmail);

const siteUrl = () => process.env.BETTER_AUTH_URL ?? "";
const pageUrl = (path: string) => new URL(path, siteUrl()).href;

/** For notes beside the email itself: a failure here must not look like a failed email. */
const ignoreFailure = () => {};

/** Remembers whether emails get through at all, so the pages can say so. */
async function send(to: string, message: Message): Promise<void> {
  try {
    await sendEmail({ to, ...renderEmail(message, siteUrl()) });
  } catch (error) {
    if (error instanceof EmailServiceDown) await markEmailDown().catch(ignoreFailure);
    throw error;
  }
  await markEmailWorking().catch(ignoreFailure);
}

async function sendLimited(to: string, message: Message): Promise<void> {
  if (!(await takeAttempt(INBOX_LIMIT, to))) return;
  try {
    await send(to, message);
  } catch (error) {
    // An address that is refused keeps its attempt, or a form could try it without end.
    if (error instanceof EmailServiceDown) {
      await giveBackAttempt(INBOX_LIMIT, to).catch(ignoreFailure);
    }
    throw error;
  }
}

/*
 * Anyone can type any address into the sign-up form, so these emails go to strangers too. They
 * include the username, which can only hold letters, numbers and underscores, and never the
 * names, which could carry an advert or a link.
 */

export function sendVerificationLink(to: string, username: string, verifyUrl: string) {
  const url = new URL(verifyUrl);
  // Better Auth would lead to whatever page the request named, or to "/".
  url.searchParams.set("callbackURL", "/login?verified=1");
  return sendLimited(to, {
    subject: "Confirm your email for Simply Study",
    scene: "morning",
    heading: "Confirm your email",
    paragraphs: [
      `Someone used this address to create the Simply Study account "${username}".`,
      "If that was you, confirm your email within an hour.",
    ],
    buttons: [{ label: "Confirm email", url: url.href }],
    showsLink: true,
    ending: `If you didn't choose the username "${username}", don't open the link. Without it, the account can't be used and is deleted.`,
  });
}

export function sendAlreadyRegistered(to: string) {
  return sendLimited(to, {
    subject: "You already have a Simply Study account",
    scene: "afternoon",
    heading: "You already have an account",
    paragraphs: [
      "Someone tried to create a Simply Study account with this address, but you already have one.",
      "Sign in, or set a new password if you forgot yours.",
    ],
    buttons: [
      { label: "Sign in", url: pageUrl("/login") },
      { label: "Set a new password", url: pageUrl("/forgot-password") },
    ],
    ending: "If this wasn't you, you can ignore this email. Nothing has changed.",
  });
}

export function sendPasswordResetLink(to: string, token: string) {
  const url = new URL(pageUrl("/reset-password"));
  url.searchParams.set("token", token);
  return sendLimited(to, {
    subject: "Set a new password for Simply Study",
    scene: "evening",
    heading: "Set a new password",
    paragraphs: ["Choose a new password within an hour. The link works once."],
    buttons: [{ label: "Set new password", url: url.href }],
    showsLink: true,
    ending: "If you didn't ask for this, you can ignore this email. Your password hasn't changed.",
  });
}

/**
 * Has no limit of its own. Each one follows a link from sendPasswordResetLink, which has one, and
 * a used-up limit must not hide that somebody took over the account.
 */
export function sendPasswordChanged(to: string, changedAt: Date, timezone: string) {
  const time = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: timezone,
  })
    .format(changedAt)
    // Newer versions of Node put a narrow space before "PM", which some mail apps can't show.
    .replaceAll("\u202f", " ");
  const place = timezone === "UTC" ? "UTC" : `${timezoneLabel(timezone)} time`;
  return send(to, {
    subject: "Your Simply Study password was changed",
    scene: "dusk",
    heading: "Your password was changed",
    paragraphs: [
      `This happened on ${time}, ${place}. Every device was signed out.`,
      "If it was you, sign in with your new password. If it wasn't, set a new one now.",
    ],
    buttons: [{ label: "Set a new password", url: pageUrl("/forgot-password") }],
    ending:
      "If it wasn't you, also change the password of this email account. The link to set a new Simply Study password is sent here.",
  });
}

/** Reminders that the student made, and chose to get by email. So it may hold what they typed too. */
export function sendReminderEmail(
  to: string,
  content: Pick<Message, "subject" | "heading" | "lists">,
) {
  return send(to, {
    ...content,
    scene: "afternoon",
    paragraphs: [],
    buttons: [{ label: "Open your reminders", url: pageUrl("/reminders") }],
    ending: "You get this because you chose an email for this reminder. Edit the reminder to stop them.",
  });
}

/**
 * The tasks of one morning, to the student's own confirmed address. So unlike the emails above, it
 * may hold what they typed. The job that sends it has limits of its own.
 */
export function sendMorningEmail(
  to: string,
  content: Pick<Message, "subject" | "heading" | "lists">,
  unsubscribeToken: string,
) {
  const url = new URL(pageUrl("/turn-off-email"));
  url.searchParams.set("token", unsubscribeToken);
  return send(to, {
    ...content,
    scene: "morning",
    paragraphs: [],
    buttons: [{ label: "Open your tasks", url: pageUrl("/tasks") }],
    ending: "You get this because the morning email is on in your settings.",
    unsubscribe: { label: "Turn it off", url: url.href },
  });
}
