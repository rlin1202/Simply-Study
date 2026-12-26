import { CircleAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { getUserId } from "@/lib/auth/session";

import { loginErrorMessage } from "./error-message";
import { SignInButtons } from "./sign-in-buttons";

export const metadata: Metadata = { title: "Sign in" };

type SearchParams = PageProps<"/login">["searchParams"];

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh flex-col items-center justify-center px-4"
    >
      <Card className="w-full max-w-[400px] rounded-lg p-6">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Sign in to Simply Study</h1>
          <p className="text-sm text-muted-foreground">
            Track deadlines, manage tasks, focus, take notes and journal in one place.
          </p>
        </div>
        {/* These need the request, so they stream in and the rest of the page is static. */}
        <Suspense fallback={null}>
          <RedirectIfSignedIn />
          <LoginError searchParams={searchParams} />
        </Suspense>
        <SignInButtons />
      </Card>
    </main>
  );
}

async function RedirectIfSignedIn() {
  if (await getUserId()) redirect("/tasks");
  return null;
}

async function LoginError({ searchParams }: { searchParams: SearchParams }) {
  const message = loginErrorMessage((await searchParams).error);
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      {message}
    </Alert>
  );
}
