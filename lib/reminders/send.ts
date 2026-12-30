import { setTimeout as wait } from "node:timers/promises";

import { getTimezone } from "@/db/queries/profiles";
import {
  claimReminderEmails,
  listEmailedReminders,
  releaseReminderEmails,
} from "@/db/queries/reminder-emails";
import { claimMornings, listMorningTasks, releaseMornings } from "@/db/queries/reminders";
import { sendMorningEmail, sendReminderEmail } from "@/lib/auth/emails";
import { canSendEmail, EmailServiceDown, emailService } from "@/lib/email/send";

import { describeReminders } from "./email-text";
import { describeMorning } from "./morning";

const PER_RUN = 50;
type Limits = { all: number; reminders: number; perStudent: number };
/**
 * Emails in 24 hours. The rest of the daily limit is for sign-ups and passwords: 500 with Gmail, 100
 * with Resend. `reminders` leaves some for the morning email, and `perStudent` some for each other.
 */
const GMAIL: Limits = { all: 300, reminders: 200, perStudent: 10 };
const RESEND: Limits = { all: 60, reminders: 40, perStudent: 3 };
/** Vercel stops a function after a few minutes. Whoever is left over then gets the next run. */
const MAX_RUN_MS = 60_000;
/** When the database is away for a moment, the students must still get back into the queue. */
const RELEASE_AGAIN_AFTER_MS = [1_000, 5_000];

export type RunResult = { sent: number; failed: number; left: number };
const NOTHING: RunResult = { sent: 0, failed: 0, left: 0 };

const perDay = () => (emailService()?.name === "Resend" ? RESEND : GMAIL);

/** One run of the morning email. */
export async function runMorningEmails(now = new Date()): Promise<RunResult> {
  if (!canSendEmail()) return NOTHING;
  const claimed = await claimMornings(now, { perRun: PER_RUN, perDay: perDay().all });
  return sendAll(claimed, releaseMornings, async (student) => {
    const { userId, email, timeZone, unsubscribeToken, morning } = student;
    const tasks = await listMorningTasks(userId, morning);
    // Otherwise they were finished a moment ago.
    if (tasks.length === 0) return null;
    return () => sendMorningEmail(email, describeMorning(tasks, morning, timeZone), unsubscribeToken);
  });
}

/** One run of the emails about reminders that students made. */
export async function runReminderEmails(now = new Date()): Promise<RunResult> {
  if (!canSendEmail()) return NOTHING;
  const { all, reminders, perStudent } = perDay();
  const claimed = await claimReminderEmails(now, {
    perRun: PER_RUN,
    perDay: reminders,
    perDayWithMornings: all,
    perStudent,
  });
  return sendAll(claimed, releaseReminderEmails, async ({ userId, email, items }) => {
    const reminders = await listEmailedReminders(userId, items);
    if (reminders.length === 0) return null;
    const timeZone = await getTimezone(userId);
    return () => sendReminderEmail(email, describeReminders(reminders, timeZone));
  });
}

/**
 * Sends one email after another, because Gmail refuses many connections at once. The log only gets
 * numbers, never an address or a title. `prepare` reads what the email says and returns how to send
 * it, or null if there is nothing to say anymore.
 */
async function sendAll<Claimed>(
  claimed: Claimed[],
  release: (claimed: Claimed[]) => Promise<void>,
  prepare: (one: Claimed) => Promise<(() => Promise<void>) | null>,
): Promise<RunResult> {
  const stopAt = Date.now() + MAX_RUN_MS;
  let [sent, failed, next] = [0, 0, 0];
  try {
    while (next < claimed.length && Date.now() < stopAt) {
      // Outside of the `try`: when the database fails here, nothing was sent yet. This student and
      // the others are released, and the run ends with the error.
      const send = await prepare(claimed[next]);
      next++;
      if (!send) continue;
      try {
        await send();
        sent++;
      } catch (error) {
        failed++;
        // Not sent again. After a timeout nobody knows whether the email arrived, and missing one
        // is better than getting two.
        console.error("An email about reminders failed:", (error as Error).message);
        if (error instanceof EmailServiceDown) break;
      }
    }
  } finally {
    await releaseSurely(() => release(claimed.slice(next)));
  }
  return { sent, failed, left: claimed.length - next };
}

async function releaseSurely(release: () => Promise<void>) {
  for (const pause of RELEASE_AGAIN_AFTER_MS) {
    try {
      return await release();
    } catch {
      await wait(pause);
    }
  }
  await release();
}
