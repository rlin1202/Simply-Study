import type { Metadata } from "next";

import { Card } from "@/components/ui/card";
import { requireProfile } from "@/lib/auth/session";
import { listTimezones } from "@/lib/settings/timezones";

import { TimezoneField } from "./timezone-field";

export const metadata: Metadata = { title: "Preferences" };

export default async function PreferencesPage() {
  const { timezone } = await requireProfile();
  return (
    <Card>
      <TimezoneField saved={timezone} groups={listTimezones(timezone)} />
    </Card>
  );
}
