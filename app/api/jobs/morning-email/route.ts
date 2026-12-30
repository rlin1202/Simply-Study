import { timingSafeEqual } from "node:crypto";

import { runMorningEmails, runReminderEmails } from "@/lib/reminders/send";

/**
 * Sends the emails about reminders and the morning email. Vercel calls this every 15 minutes (vercel.json) and sends CRON_SECRET along. Without the secret
 * in the settings, nobody can start it.
 */
export async function POST(request: Request) {
  if (!isFromVercel(request.headers.get("authorization"))) {
    return new Response("Unauthorized", { status: 401 });
  }
  // These have a time of their own, and the morning email has hours.
  const reminders = await runReminderEmails();
  const mornings = await runMorningEmails();
  for (const [name, { sent, failed, left }] of Object.entries({ reminders, mornings })) {
    if (sent + failed + left > 0) console.info("Emails sent by the job:", name, { sent, failed, left });
  }
  return Response.json({ reminders, mornings });
}

function isFromVercel(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const [given, expected] = [Buffer.from(header), Buffer.from(`Bearer ${secret}`)];
  return given.length === expected.length && timingSafeEqual(given, expected);
}
