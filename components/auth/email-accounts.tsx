import { connection } from "next/server";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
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
  return canSendEmail() ? children : otherwise;
}

export function EmailAccountsOff() {
  return (
    <p className="text-sm">
      Accounts with an email and password aren&apos;t available yet. Continue with Google or GitHub
      on the login page instead.
    </p>
  );
}
