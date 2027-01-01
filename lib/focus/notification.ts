/*
 * Notifications go through a service worker, because Chrome on Android shows no others. The file
 * does nothing else: it never answers requests and keeps no copies of pages, so it can't show an
 * old version of the app.
 */

const WORKER = "/focus-notifications.js";
/** Only the Focus page belongs to it. */
const SCOPE = "/focus";
const TAG = "focus-phase";

/** False on an iPhone, unless the app was added to the home screen. */
export const canNotify = () => "Notification" in window && "serviceWorker" in navigator;
export const mayNotify = () => canNotify() && Notification.permission === "granted";

/** Asks for the permission. Resolves to what went wrong, or null. */
export async function allowNotifications(): Promise<string | null> {
  if ((await Notification.requestPermission()) !== "granted") {
    return "Your browser doesn't allow notifications from Simply Study. Allow them in the browser's settings for this site, then try again.";
  }
  await navigator.serviceWorker.register(WORKER, { scope: SCOPE });
  return null;
}

export async function notify({ title, body }: { title: string; body: string }, silent: boolean) {
  // Registered again, which does nothing if it is there. Clearing the browser's data removes it.
  const registration = await navigator.serviceWorker.register(WORKER, { scope: SCOPE });
  await activated(registration);
  // The same tag, so a new one takes the place of the last one.
  await registration.showNotification(title, { body, tag: TAG, silent, icon: "/icon.png" });
}

/** A worker that was just registered can't show anything yet. */
function activated({ active, waiting, installing }: ServiceWorkerRegistration): Promise<void> {
  const worker = installing ?? waiting;
  if (active || !worker) return Promise.resolve();
  return new Promise((resolve, reject) => {
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") resolve();
      if (worker.state === "redundant") reject(new Error("The service worker didn't start."));
    });
  });
}
