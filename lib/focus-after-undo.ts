import { focusFirst } from "./focus-first";

/**
 * Undo sits in a message that closes, and the keyboard focus is lost with it. This hands it to what
 * came back, unless the person has gone on to something else.
 */
export function focusAfterUndo(id: string) {
  const { activeElement } = document;
  if (activeElement !== document.body && !activeElement?.closest("[data-sonner-toaster]")) return;
  focusFirst(id);
  // When the focus leaves a message, Sonner gives it to what had it before, but only once.
  if (document.activeElement?.id !== id) focusFirst(id);
}
