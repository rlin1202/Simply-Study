/*
 * Remembers in the browser that a session is running, so that the Focus page hides the navigation
 * from the first moment. The server only knows it once it has read the database, and until then
 * the page showed the navigation and then jumped. A wrong hint, for example after a session was
 * ended on another device, only hides the navigation until the page has loaded or failed.
 */

const KEY = "focus-session-open";

/** Runs in the page's HTML before anything is drawn. React is not there yet. */
export const SESSION_HINT_SCRIPT = `try{if(localStorage.getItem("${KEY}"))document.documentElement.dataset.sessionHint=""}catch{}`;

export function rememberSession(isOpen: boolean) {
  document.documentElement.toggleAttribute("data-session-hint", isOpen);
  try {
    if (isOpen) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage can be turned off. The page then only jumps as it did before.
  }
}
