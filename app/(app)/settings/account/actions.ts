"use server";

import { canEmailAgain } from "@/lib/auth/emails";
import { requireAccount } from "@/lib/auth/session";

/** Whether another link may go to the student's own inbox. The email comes from the session. */
export async function canEmailMeAction(): Promise<boolean> {
  const { email } = await requireAccount();
  return canEmailAgain(email);
}
