/** Sends one email with your settings: `pnpm email:test you@example.com` */
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import { emailService } from "@/lib/email/send";
import { emailSchema } from "@/lib/auth/input";

// The first file that sets a variable wins, as in Next.js.
for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);

async function main(): Promise<string> {
  const to = emailSchema.safeParse(process.argv[2]);
  if (!to.success) throw new Error("Name the address to send to: pnpm email:test you@example.com");

  const service = emailService();
  if (!service) {
    throw new Error("Set GMAIL_USER and GMAIL_APP_PASSWORD in .env.local first. See .env.example.");
  }
  await service.send({
    to: to.data,
    subject: "Simply Study can send email",
    text: "This is a test. If you can read it, your email settings work.",
  });
  return `${service.name} accepted the email. Look in your inbox and the spam folder.`;
}

main().then(console.info, (error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
