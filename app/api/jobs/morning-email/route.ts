import { timingSafeEqual } from "node:crypto";

import { runMorningEmails } from "@/lib/reminders/send";

/**
 * Vercel calls this every 15 minutes (vercel.json) and sends CRON_SECRET along. Without the secret
 * in the settings, nobody can start it.
 */
export async function POST(request: Request) {
  if (!isFromVercel(request.headers.get("authorization"))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await runMorningEmails();
  if (result.sent + result.failed + result.left > 0) console.info("Morning emails:", result);
  return Response.json(result);
}

function isFromVercel(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const [given, expected] = [Buffer.from(header), Buffer.from(`Bearer ${secret}`)];
  return given.length === expected.length && timingSafeEqual(given, expected);
}
