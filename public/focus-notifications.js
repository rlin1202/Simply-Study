// Shows the notification at the end of a focus phase, and nothing else. It has no "fetch" listener on
// purpose, so every page still comes from the server. lib/focus/notification.ts registers it.

addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openFocus());
});

async function openFocus() {
  const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find(({ url }) => new URL(url).pathname === "/focus");
  if (open) await open.focus();
  else await clients.openWindow("/focus");
}
