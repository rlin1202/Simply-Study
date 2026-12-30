import type { Metadata } from "next";

import { Card } from "@/components/ui/card";
import { requireProfile } from "@/lib/auth/session";
import { canSendEmail } from "@/lib/email/send";
import { listTimezones } from "@/lib/settings/timezones";

import { MorningEmailField } from "./morning-email-field";
import { TimezoneField } from "./timezone-field";

export const metadata: Metadata = { title: "Preferences" };

export default async function PreferencesPage() {
  const { timezone, morningEmail } = await requireProfile();
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <TimezoneField saved={timezone} groups={listTimezones(timezone)} />
      </Card>
      {canSendEmail() && (
        <Card>
          <MorningEmailField saved={morningEmail} />
        </Card>
      )}
    </div>
  );
}
