const OPEN_LAYERS = '[data-slot$="-content"][data-state="open"]';

/** Whether something is open over a dialog, such as its date picker. */
export function hasLayerAbove(dialog: Element | null): boolean {
  if (!dialog) return false;
  // Each layer is added at the end of the page, so what comes after the dialog is above it.
  return [...document.querySelectorAll(OPEN_LAYERS)].some(
    (layer) => dialog.compareDocumentPosition(layer) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

/** Closes what is open over a dialog. Returns whether there was anything. */
export function closeLayerAbove(dialog: Element | null): boolean {
  if (!hasLayerAbove(dialog)) return false;
  // Radix knows which one is on top, and closes that on Escape.
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  return true;
}
