import type { Metadata } from "next";

import { AuthCard } from "@/components/auth/auth-card";
import { EmailAccounts, EmailAccountsOff } from "@/components/auth/email-accounts";
import { TextLink } from "@/components/auth/text-link";

import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Forgot your password?"
      description="Enter your email and we'll send you a link to set a new one."
    >
      <EmailAccounts otherwise={<EmailAccountsOff />}>
        <ForgotPasswordForm />
      </EmailAccounts>
      <TextLink href="/login" className="self-start">
        Back to sign in
      </TextLink>
    </AuthCard>
  );
}
