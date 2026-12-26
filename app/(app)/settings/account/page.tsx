import type { Metadata } from "next";

import { EmailAccounts } from "@/components/auth/email-accounts";
import { Card } from "@/components/ui/card";
import { requireAccount } from "@/lib/auth/session";

import { PasswordLink } from "./password-link";
import { SettingRow } from "./setting-row";
import { SignOutAllButton } from "./sign-out-all-button";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountPage() {
  const { email } = await requireAccount();
  return (
    <Card>
      <SettingRow title="Email">{email}</SettingRow>
      {/* Without a way to send email there are no passwords either. */}
      <EmailAccounts>
        <PasswordLink email={email} />
      </EmailAccounts>
      <SettingRow title="Signed-in devices" action={<SignOutAllButton />}>
        Signs you out everywhere, also here.
      </SettingRow>
    </Card>
  );
}
