import {
  claimMornings,
  listMorningTasks,
  releaseMornings,
  type ClaimedMorning,
} from "@/db/queries/reminders";
import { sendMorningEmail } from "@/lib/auth/emails";
import { canSendEmail, EmailServiceDown, emailService } from "@/lib/email/send";

import { describeMorning } from "./morning";

const PER_RUN = 50;
/** The rest of the daily limit is for sign-ups and passwords: 500 with Gmail, 100 with Resend. */
const PER_DAY = { Gmail: 300, Resend: 60 } as Record<string, number>;
/** Vercel stops a function after a few minutes. Whoever is left over then gets the next run. */
const MAX_RUN_MS = 60_000;

export type RunResult = { sent: number; failed: number; left: number };

/**
 * One run of the job. It sends one email after another, because Gmail refuses many connections at
 * once. The log only gets numbers, never an address or a title.
 */
export async function runMorningEmails(now = new Date()): Promise<RunResult> {
  if (!canSendEmail()) return { sent: 0, failed: 0, left: 0 };
  const perDay = PER_DAY[emailService()?.name ?? "Gmail"];
  const claimed = await claimMornings(now, { perRun: PER_RUN, perDay });

  const stopAt = Date.now() + MAX_RUN_MS;
  let [sent, failed, next] = [0, 0, 0];
  try {
    while (next < claimed.length && Date.now() < stopAt) {
      const student = claimed[next++];
      try {
        if (await sendTo(student)) sent++;
      } catch (error) {
        failed++;
        // Not sent again. After a timeout nobody knows whether the email arrived, and missing one
        // is better than getting two.
        console.error("A morning email failed:", (error as Error).message);
        if (error instanceof EmailServiceDown) break;
      }
    }
  } finally {
    await releaseMornings(claimed.slice(next));
  }
  return { sent, failed, left: claimed.length - next };
}

async function sendTo({ userId, email, timeZone, unsubscribeToken, morning }: ClaimedMorning) {
  const tasks = await listMorningTasks(userId, morning);
  // They were finished a moment ago.
  if (tasks.length === 0) return false;
  await sendMorningEmail(email, describeMorning(tasks, morning, timeZone), unsubscribeToken);
  return true;
}
