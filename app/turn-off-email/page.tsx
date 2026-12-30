import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { TextLink } from "@/components/auth/text-link";
import { Skeleton } from "@/components/ui/skeleton";

import { TurnOffForm } from "./turn-off-form";

export const metadata: Metadata = {
  title: "Turn off the morning email",
  // The address contains the token, so it must not be passed on to another page.
  referrer: "no-referrer",
};

/** Mail apps open links by themselves to check them, so opening this page changes nothing yet. */
export default function TurnOffEmailPage({ searchParams }: PageProps<"/turn-off-email">) {
  return (
    <AuthCard
      title="Turn off the morning email"
      description="You won't get the list of tasks any more. You can turn it on again in Settings."
    >
      <Suspense fallback={<Skeleton className="h-9 w-full touch:h-11" />}>
        <Form searchParams={searchParams} />
      </Suspense>
      <TextLink href="/settings/preferences" className="self-start">
        Open Settings
      </TextLink>
    </AuthCard>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/turn-off-email">, "searchParams">) {
  const { token } = await searchParams;
  return <TurnOffForm token={typeof token === "string" ? token : ""} />;
}
