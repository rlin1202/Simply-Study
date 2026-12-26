import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { TextLink } from "@/components/auth/text-link";
import { Skeleton } from "@/components/ui/skeleton";

import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = {
  title: "Set a new password",
  // The address contains the token, so it must not be passed on to another page.
  referrer: "no-referrer",
};

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <AuthCard
      title="Set a new password"
      description="You'll be signed out on every device and can then sign in with it."
    >
      <Suspense fallback={<Skeleton className="h-28 w-full" />}>
        <Form searchParams={searchParams} />
      </Suspense>
      <TextLink href="/forgot-password" className="self-start">
        Send a new link
      </TextLink>
    </AuthCard>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/reset-password">, "searchParams">) {
  const { token } = await searchParams;
  return <ResetPasswordForm token={typeof token === "string" ? token : ""} />;
}
