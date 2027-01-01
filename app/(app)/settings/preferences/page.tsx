import type { Metadata } from "next";

import { FocusAlertFields } from "@/components/focus-alert-fields";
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
      {canSendEmail() && (
        <Card>
          <MorningEmailField saved={morningEmail} />
        </Card>
      )}
      <Card>
        <FocusAlertFields />
      </Card>
      {/* Last, because it grows once the browser has said which timezone the device is in. */}
      <Card>
        <TimezoneField saved={timezone} groups={listTimezones(timezone)} />
      </Card>
    </div>
  );
}
