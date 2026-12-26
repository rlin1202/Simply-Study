import type { Metadata } from "next";

import { Card } from "@/components/ui/card";
import { requireAccount } from "@/lib/auth/session";

import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profile settings" };

export default async function ProfilePage() {
  const { firstName, lastName, username } = await requireAccount();
  return (
    <Card>
      <ProfileForm account={{ firstName, lastName, username }} />
    </Card>
  );
}
