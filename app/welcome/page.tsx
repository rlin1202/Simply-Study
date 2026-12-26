import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccount } from "@/lib/auth/session";

import { WelcomeForm } from "./welcome-form";

export const metadata: Metadata = { title: "Choose a username" };

/** Google and GitHub give us no username, so this follows someone's first sign-in with them. */
export default function WelcomePage() {
  return (
    <AuthCard title="Welcome to Simply Study" description="Check your name and choose a username.">
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Form />
      </Suspense>
      <SignOutButton />
    </AuthCard>
  );
}

async function Form() {
  const { isComplete, firstName, lastName, username } = await requireAccount();
  if (isComplete) redirect("/tasks");
  return <WelcomeForm account={{ firstName, lastName, username }} />;
}
