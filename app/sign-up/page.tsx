import type { Metadata } from "next";

import { AuthCard } from "@/components/auth/auth-card";
import { EmailAccounts, EmailAccountsOff } from "@/components/auth/email-accounts";
import { TextLink } from "@/components/auth/text-link";

import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <AuthCard
      title="Create an account"
      description="We'll email you a link to confirm your address."
    >
      <EmailAccounts otherwise={<EmailAccountsOff />}>
        <SignUpForm />
      </EmailAccounts>
      <p className="text-sm text-muted-foreground">
        Already have an account, or want to use Google or GitHub?{" "}
        <TextLink href="/login" className="text-foreground">
          Sign in
        </TextLink>
      </p>
    </AuthCard>
  );
}
