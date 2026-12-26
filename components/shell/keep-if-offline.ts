import { toast } from "sonner";

/** For `onSubmit` of a sign-out form. Offline it would end on an error page that says nothing. */
export function keepIfOffline(event: React.FormEvent) {
  if (navigator.onLine) return;
  event.preventDefault();
  toast.error("You're offline, so you are still signed in. Try again when you're connected.");
}
