import { unstable_isUnrecognizedActionError } from "next/navigation";

/** Copying comes first, because a reload drops what was typed. */
export const APP_UPDATED = "The app was updated. Copy any text you typed, then reload the page.";

/**
 * Whether a Server Action failed because the app was updated. Each build can give the actions new
 * ids, so a tab that was open before asks for one that is gone. Trying again never helps then.
 */
export const isAppUpdated = (error: unknown) => unstable_isUnrecognizedActionError(error);

/** What to say when a Server Action threw. */
export function actionError(error: unknown, otherwise: string): string {
  return isAppUpdated(error) ? APP_UPDATED : otherwise;
}
