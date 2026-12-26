import type { Metadata } from "next";

import { AuthCard } from "@/components/auth/auth-card";
import { TextLink } from "@/components/auth/text-link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <AuthCard title="Page not found" description="The address may be wrong, or the page has moved.">
      <TextLink href="/" className="self-start">
        Go to Home
      </TextLink>
    </AuthCard>
  );
}
