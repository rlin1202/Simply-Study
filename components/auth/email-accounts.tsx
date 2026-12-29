import { CircleAlertIcon } from "lucide-react";
import { io } from "next/cache";
import { connection } from "next/server";
import { Suspense } from "react";

import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { isEmailDown } from "@/db/queries/email-status";
import { canSendEmail } from "@/lib/email/send";

/** Shows `children` only where email and password accounts are switched on. */
export function EmailAccounts({
  children,
  otherwise,
}: {
  children: React.ReactNode;
  otherwise?: React.ReactNode;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-48 w-full" />}>
      <Switch otherwise={otherwise}>{children}</Switch>
    </Suspense>
  );
}

async function Switch({ children, otherwise }: Parameters<typeof EmailAccounts>[0]) {
  // The setting belongs to the running server, so it must not be fixed when the app is built.
  await connection();
  if (!canSendEmail()) return otherwise;
  return (
    <>
      <Suspense fallback={null}>
        <EmailDownNotice />
      </Suspense>
      {children}
    </>
  );
}

/**
 * Everyone sees this while emails fail, whatever they typed. A message about one email would
 * reveal whether that address has an account.
 */
export async function EmailDownNotice() {
  // A prefetch must not open the database, wherever this is shown (see lib/auth/session.ts).
  await io();
  // Without the notice the forms still work, so a failed lookup must not take them away.
  if (!(await isEmailDown().catch(() => false))) return null;
  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      Email isn&apos;t working right now, so a link you ask for may not arrive. Please try again
      later.
    </Alert>
  );
}

export function EmailAccountsOff() {
  return (
    <p className="text-sm">
      Accounts with an email and password aren&apos;t available yet. Continue with Google or GitHub
      on the login page instead.
    </p>
  );
}
