import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { EmailAccounts } from "@/components/auth/email-accounts";
import { Alert } from "@/components/ui/alert";
import { getUserId } from "@/lib/auth/session";

import { loginMessage } from "./message";
import { PasswordForm } from "./password-form";
import { SignInButtons } from "./sign-in-buttons";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard
      title="Sign in to Simply Study"
      description="Track deadlines, manage tasks, focus, take notes and journal in one place."
    >
      {/* These need the request, so they stream in and the rest of the page is static. */}
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
        <Message searchParams={searchParams} />
      </Suspense>
      <EmailAccounts>
        <PasswordForm />
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span aria-hidden className="flex-1 border-t border-border" />
          or
          <span aria-hidden className="flex-1 border-t border-border" />
        </div>
      </EmailAccounts>
      <SignInButtons />
    </AuthCard>
  );
}

async function RedirectIfSignedIn() {
  let userId: string | null = null;
  try {
    userId = await getUserId();
  } catch (error) {
    unstable_rethrow(error);
    // The database is out of reach. The form still works once it is back.
  }
  if (userId) redirect("/");
  return null;
}

async function Message({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const message = loginMessage(await searchParams);
  if (!message) return null;
  return (
    <Alert variant={message.isError ? "destructive" : "default"}>
      {message.isError ? <CircleAlertIcon aria-hidden /> : <CircleCheckIcon aria-hidden />}
      {message.text}
    </Alert>
  );
}
